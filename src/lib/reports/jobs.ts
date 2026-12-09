/**
 * Report and notification jobs, run by Trigger.dev tasks (and the CLI script)
 * with the service-role client.
 *
 * - Daily: after the daily research run, each user with tracked programmes gets
 *   change alerts and deadline reminders, and a daily report only when their
 *   programmes changed. Re-running is harmless (dedupe keys, one daily report
 *   per user and day).
 * - On demand: a report the user requested (QUEUED row) is built and completed.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatJson } from "../ai/deepseek";
import type { Database } from "../supabase/database.types";
import { changeNotificationText, classifyChange, dueReminders, reminderNotificationText } from "./alerts";
import { buildReport, type ReportContent } from "./content";
import { loadReport } from "./load";
import { generateSummary } from "./summary";

type Db = SupabaseClient<Database>;
type NotificationRow = Database["public"]["Tables"]["notifications"]["Insert"];
export type CreatedNotification = Database["public"]["Tables"]["notifications"]["Row"];

export type JobDeps = {
  db: Db;
  /** null: reports are built without the AI summary. */
  chat: ChatJson | null;
  now?: () => Date;
  log?: (message: string) => void;
  /** Called with each user's newly created notifications (email delivery). */
  deliver?: (userId: string, notifications: CreatedNotification[]) => Promise<void>;
};

/** On-demand reports cover changes from the last 7 days. */
const ON_DEMAND_PERIOD_DAYS = 7;

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

type Result = { data: unknown; error: { message: string } | null };

function check<R extends Result>(result: R, what: string): NonNullable<R["data"]> {
  if (result.error || result.data == null) throw new Error(`Could not ${what}: ${result.error?.message ?? "no data"}`);
  return result.data as NonNullable<R["data"]>;
}

/** Like check, for a single row that may not exist. */
function maybe<R extends Result>(result: R, what: string): R["data"] {
  if (result.error) throw new Error(`Could not ${what}: ${result.error.message}`);
  return result.data;
}

/** Inserts notifications, skipping ones already sent (same user and dedupe key). Returns only new ones. */
export async function createNotifications(db: Db, rows: NotificationRow[]): Promise<CreatedNotification[]> {
  if (!rows.length) return [];
  return check(
    await db.from("notifications").upsert(rows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true }).select(),
    "save notifications",
  );
}

async function withSummary(deps: JobDeps, content: ReportContent): Promise<string | null> {
  if (!deps.chat) return null;
  try {
    const result = await generateSummary(content, deps.chat);
    if (result.summary === null) deps.log?.(`No summary: ${result.reason}`);
    return result.summary;
  } catch (error) {
    // The report stands on its own; a failed summary never fails it.
    deps.log?.(`Summary failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Daily
// ---------------------------------------------------------------------------

export type DailyResult = { users: number; reports: number; notifications: number };

export async function runDailyReports(deps: JobDeps): Promise<DailyResult> {
  const { db } = deps;
  const tracked = check(
    await db.from("user_programmes").select("user_id, programme_id").neq("tracking_status", "ARCHIVED"),
    "load tracked programmes",
  );
  const byUser = new Map<string, string[]>();
  for (const row of tracked) byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row.programme_id]);

  const result: DailyResult = { users: byUser.size, reports: 0, notifications: 0 };
  for (const [userId, programmeIds] of byUser) {
    const outcome = await dailyForUser(deps, userId, programmeIds);
    result.reports += outcome.report ? 1 : 0;
    result.notifications += outcome.notifications;
  }
  return result;
}

export async function dailyForUser(deps: JobDeps, userId: string, programmeIds: string[]) {
  const { db } = deps;
  const now = (deps.now ?? (() => new Date()))().toISOString();
  const today = now.slice(0, 10);

  const last = maybe(
    await db
      .from("reports")
      .select("id, report_date, period_end")
      .eq("user_id", userId)
      .eq("kind", "DAILY")
      .order("report_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
    "load the last daily report",
  );
  // Changes since the last daily report; the first one looks back one day.
  const periodStart = last?.report_date === today ? null : (last?.period_end ?? new Date(Date.parse(now) - 86_400_000).toISOString());
  if (last?.report_date === today) {
    deps.log?.(`User ${userId}: today's daily report exists already`);
  }

  const { input, alertChanges } = await loadReport(db, { programmeIds, periodStart: periodStart ?? today, periodEnd: now, generatedAt: now });
  const content = buildReport(input);

  const rows: NotificationRow[] = [];
  const hrefOf = new Map(input.programmes.map((p) => [p.id, p.href]));
  for (const change of alertChanges) {
    const kind = classifyChange(change);
    if (!kind) continue;
    const text = changeNotificationText(kind, change, { name: change.programmeName, universityName: change.universityName, academicYear: change.academicYear });
    rows.push({ user_id: userId, kind: "CHANGE", ...text, href: hrefOf.get(change.programmeId) ?? null, programme_id: change.programmeId, dedupe_key: `change:${change.id}` });
  }
  for (const reminder of dueReminders(content.upcoming)) {
    rows.push({
      user_id: userId,
      kind: "DEADLINE",
      ...reminderNotificationText(reminder.item),
      href: reminder.item.href,
      programme_id: reminder.item.programmeId,
      dedupe_key: reminder.dedupeKey,
    });
  }

  let reportId: string | null = null;
  if (periodStart && content.totals.changes > 0) {
    const summary = await withSummary(deps, content);
    const report = check(
      await db
        .from("reports")
        .insert({
          user_id: userId,
          kind: "DAILY",
          title: `Daily report – ${longDate(now)}`,
          status: "COMPLETED",
          content: content as unknown as Database["public"]["Tables"]["reports"]["Insert"]["content"],
          summary,
          period_start: periodStart,
          period_end: now,
          report_date: today,
          started_at: now,
          completed_at: new Date().toISOString(),
        })
        .select("id")
        .single(),
      "save the daily report",
    );
    reportId = report.id;
    const changes = content.totals.changes;
    rows.push({
      user_id: userId,
      kind: "REPORT",
      title: `Daily report: ${changes} ${changes === 1 ? "change" : "changes"} in your programmes`,
      body: content.totals.verifiedChanges === 0 ? "No verified changes: none of them was found on an official page." : null,
      href: `/reports/${report.id}`,
      report_id: report.id,
      dedupe_key: `report:daily:${today}`,
    });
  }

  const created = await createNotifications(db, rows);
  if (created.length && deps.deliver) await deps.deliver(userId, created);
  deps.log?.(`User ${userId}: ${programmeIds.length} programmes, ${content.totals.changes} changes, report ${reportId ? "created" : "not needed"}, ${created.length} new notifications`);
  return { report: reportId, notifications: created.length };
}

// ---------------------------------------------------------------------------
// On demand
// ---------------------------------------------------------------------------

async function scopeProgrammeIds(db: Db, report: { user_id: string; kind: string; scope_id: string | null }): Promise<string[]> {
  switch (report.kind) {
    case "TRACKER": {
      const rows = check(
        await db.from("user_programmes").select("programme_id").eq("user_id", report.user_id).neq("tracking_status", "ARCHIVED"),
        "load tracked programmes",
      );
      return rows.map((r) => r.programme_id);
    }
    case "PROGRAMME":
      return report.scope_id ? [report.scope_id] : [];
    case "UNIVERSITY": {
      const rows = check(await db.from("programmes").select("id").eq("university_id", report.scope_id!), "load programmes");
      return rows.map((r) => r.id);
    }
    case "COUNTRY": {
      const rows = check(
        await db.from("programmes").select("id, university:universities!inner(country_id)").eq("university.country_id", report.scope_id!),
        "load programmes",
      );
      return rows.map((r) => r.id);
    }
    default:
      throw new Error(`Unsupported report kind ${report.kind}`);
  }
}

export async function runOnDemandReport(deps: JobDeps, reportId: string): Promise<{ status: "COMPLETED" | "FAILED" | "SKIPPED" }> {
  const { db } = deps;
  const report = maybe(await db.from("reports").select("id, user_id, kind, scope_id, title, status").eq("id", reportId).maybeSingle(), "load the report");
  if (!report) throw new Error(`Report ${reportId} not found`);
  // A retried task must not redo a finished report.
  if (report.status === "COMPLETED") return { status: "SKIPPED" };

  const startedAt = new Date().toISOString();
  await db.from("reports").update({ status: "RUNNING", started_at: startedAt, error: null }).eq("id", reportId);
  try {
    const programmeIds = await scopeProgrammeIds(db, report);
    if (!programmeIds.length) throw new Error(report.kind === "TRACKER" ? "You are not tracking any programmes yet." : "No programmes found for this report.");
    const now = (deps.now ?? (() => new Date()))().toISOString();
    const periodStart = new Date(Date.parse(now) - ON_DEMAND_PERIOD_DAYS * 86_400_000).toISOString();
    const { input } = await loadReport(db, { programmeIds, periodStart, periodEnd: now, generatedAt: now });
    const content = buildReport(input);
    const summary = await withSummary(deps, content);
    maybe(
      await db
        .from("reports")
        .update({
          status: "COMPLETED",
          content: content as unknown as Database["public"]["Tables"]["reports"]["Update"]["content"],
          summary,
          period_start: periodStart,
          period_end: now,
          completed_at: new Date().toISOString(),
        })
        .eq("id", reportId),
      "save the report",
    );
    await createNotifications(db, [
      { user_id: report.user_id, kind: "REPORT", title: `Report ready: ${report.title}`, href: `/reports/${reportId}`, report_id: reportId, dedupe_key: `report:${reportId}` },
    ]);
    // No email for on-demand reports: the user is in the app waiting for it.
    return { status: "COMPLETED" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.from("reports").update({ status: "FAILED", error: message, completed_at: new Date().toISOString() }).eq("id", reportId);
    deps.log?.(`Report ${reportId} failed: ${message}`);
    return { status: "FAILED" };
  }
}
