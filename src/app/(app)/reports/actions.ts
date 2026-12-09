"use server";

import { tasks } from "@trigger.dev/sdk";
import { refresh } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { generateReport } from "@/trigger/reports";

export type ReportActionResult = { ok: true; id?: string } | { ok: false; message: string };

const Request = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("TRACKER") }),
  z.object({ kind: z.enum(["COUNTRY", "UNIVERSITY", "PROGRAMME"]), scopeId: z.uuid(), scopeLabel: z.string().min(1).max(300) }),
]);

const TITLES = { TRACKER: "My tracked programmes", COUNTRY: "Country", UNIVERSITY: "University", PROGRAMME: "Programme" } as const;

/** Queues an on-demand report (RLS lets users insert only QUEUED, non-daily reports for themselves) and starts the job. */
export async function requestReport(input: unknown): Promise<ReportActionResult> {
  const parsed = Request.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose what the report should cover." };
  const request = parsed.data;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { ok: false, message: "Please sign in again." };

  const title = request.kind === "TRACKER" ? TITLES.TRACKER : request.scopeLabel;
  const { data, error } = await supabase
    .from("reports")
    .insert({ kind: request.kind, scope_id: request.kind === "TRACKER" ? null : request.scopeId, title })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: "Could not request the report. Please try again." };

  try {
    await tasks.trigger<typeof generateReport>("generate-report", { reportId: data.id });
  } catch (triggerError) {
    console.error("could not start the report job", triggerError);
    // Mark it failed so the page does not wait forever; the user can request it again.
    await createAdminClient()
      .from("reports")
      .update({ status: "FAILED", error: "The report job could not be started. Please try again later." })
      .eq("id", data.id);
  }
  refresh();
  return { ok: true, id: data.id };
}

export async function deleteReport(id: string): Promise<ReportActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Unknown report." };
  const supabase = await createClient();
  const { error } = await supabase.from("reports").delete().eq("id", id);
  if (error) return { ok: false, message: "Could not delete the report." };
  refresh();
  return { ok: true };
}

/** Marks some notifications, or all unread ones, as read. */
export async function markNotificationsRead(ids: string[] | "all"): Promise<ReportActionResult> {
  if (ids !== "all" && !z.array(z.uuid()).max(100).safeParse(ids).success) return { ok: false, message: "Unknown notification." };
  const supabase = await createClient();
  let query = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids !== "all") query = query.in("id", ids);
  const { error } = await query;
  if (error) return { ok: false, message: "Could not update notifications." };
  refresh();
  return { ok: true };
}
