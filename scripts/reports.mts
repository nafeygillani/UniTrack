/**
 * Runs the report jobs locally (the same code the Trigger.dev tasks run).
 *   npm run reports -- --daily --dry-run [--days 7]   print what the daily job would send, save nothing
 *   npm run reports -- --daily                         create today's notifications and daily reports
 *   npm run reports -- --report <id>                   build a requested (QUEUED) report
 */
import { createDeepseekChat } from "../src/lib/ai/deepseek";
import { classifyChange, changeNotificationText, dueReminders, reminderNotificationText } from "../src/lib/reports/alerts";
import { buildReport } from "../src/lib/reports/content";
import { createEmailDelivery, emailConfigFromEnv } from "../src/lib/reports/email";
import { runDailyReports, runOnDemandReport } from "../src/lib/reports/jobs";
import { loadReport } from "../src/lib/reports/load";
import { generateSummary } from "../src/lib/reports/summary";
import { createServiceClient } from "../src/lib/research/service-client";

const args = process.argv.slice(2);
const value = (flag: string) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const db = createServiceClient();
const chat = process.env.DEEPSEEK_API_KEY ? createDeepseekChat(process.env.DEEPSEEK_API_KEY) : null;
const log = (message: string) => console.log(message);

if (args.includes("--daily") && args.includes("--dry-run")) {
  const days = Number(value("--days") ?? 1);
  const now = new Date().toISOString();
  const periodStart = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data: tracked, error } = await db.from("user_programmes").select("user_id, programme_id").neq("tracking_status", "ARCHIVED");
  if (error) throw error;
  const byUser = new Map<string, string[]>();
  for (const row of tracked ?? []) byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row.programme_id]);

  for (const [userId, programmeIds] of byUser) {
    const { input, alertChanges } = await loadReport(db, { programmeIds, periodStart, periodEnd: now, generatedAt: now });
    const content = buildReport(input);
    console.log(`\n=== User ${userId.slice(0, 8)}…: ${programmeIds.length} programmes, changes in the last ${days} day(s)`);
    console.log("Totals:", content.totals);
    console.log("Upcoming:");
    for (const u of content.upcoming.slice(0, 8)) console.log(`  ${u.date} (${u.daysLeft}d) ${u.label} · ${u.universityName} – ${u.programmeName} [${u.status}]`);
    console.log("Alerts:");
    for (const change of alertChanges) {
      const kind = classifyChange(change);
      if (!kind) continue;
      const text = changeNotificationText(kind, change, { name: change.programmeName, universityName: change.universityName, academicYear: change.academicYear });
      console.log(`  [${kind}] ${text.title} — ${text.body}`);
    }
    console.log(`  (${alertChanges.length} changes in period, ${alertChanges.filter((c) => !classifyChange(c)).length} not alerting)`);
    console.log("Reminders due:");
    for (const r of dueReminders(content.upcoming)) console.log(`  ${reminderNotificationText(r.item).title} — ${reminderNotificationText(r.item).body}`);
    if (chat && args.includes("--summary")) {
      const result = await generateSummary(content, chat);
      console.log("Summary:", result.summary ?? `(none: ${"reason" in result ? result.reason : ""})`);
    }
  }
} else if (args.includes("--daily")) {
  const email = emailConfigFromEnv();
  if (!email) console.log("RESEND_API_KEY not set: no emails will be sent");
  console.log(await runDailyReports({ db, chat, log, deliver: email ? createEmailDelivery(db, email, log) : undefined }));
} else if (value("--report")) {
  console.log(await runOnDemandReport({ db, chat, log }, value("--report")!));
} else {
  console.error("Choose: --daily [--dry-run [--days N] [--summary]] or --report <id>");
  process.exit(1);
}
