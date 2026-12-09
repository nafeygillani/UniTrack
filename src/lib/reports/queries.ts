import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { buildReport, type ReportContent, type UpcomingDate } from "./content";
import { loadReport } from "./load";

/*
 * Reads of the signed-in user's reports and notifications, through their
 * session (RLS: owner only). Call inside <Suspense>.
 */

type Tables = Database["public"]["Tables"];
export type ReportKind = Database["public"]["Enums"]["report_kind"];
export type JobStatus = Database["public"]["Enums"]["job_status"];

export type ReportListItem = Pick<Tables["reports"]["Row"], "id" | "kind" | "title" | "status" | "summary" | "error" | "created_at" | "completed_at">;

export const listReports = cache(async (): Promise<ReportListItem[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reports")
    .select("id, kind, title, status, summary, error, created_at, completed_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`Could not load reports: ${error.message}`);
  return data;
});

export type ReportDetail = Omit<Tables["reports"]["Row"], "content"> & { content: ReportContent | null };

export const getReport = cache(async (id: string): Promise<ReportDetail | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("reports").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load the report: ${error.message}`);
  return data ? { ...data, content: data.content as unknown as ReportContent | null } : null;
});

export type NotificationItem = Pick<Tables["notifications"]["Row"], "id" | "kind" | "title" | "body" | "href" | "read_at" | "created_at">;

export const listNotifications = cache(async (limit = 20): Promise<{ items: NotificationItem[]; unread: number }> => {
  const supabase = await createClient();
  const [items, unread] = await Promise.all([
    supabase.from("notifications").select("id, kind, title, body, href, read_at, created_at").order("created_at", { ascending: false }).limit(limit),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  if (items.error) throw new Error(`Could not load notifications: ${items.error.message}`);
  return { items: items.data, unread: unread.count ?? 0 };
});

export type ScopeOption = { id: string; label: string };

/** What an on-demand report can cover: a country, a university or a programme of the catalogue. */
export const getReportScopes = cache(async (): Promise<{ countries: ScopeOption[]; universities: ScopeOption[]; programmes: ScopeOption[] }> => {
  const supabase = await createClient();
  const [countries, universities, programmes] = await Promise.all([
    supabase.from("countries").select("id, name").order("name"),
    supabase.from("universities").select("id, name").order("name"),
    supabase.from("programmes").select("id, name, university:universities!inner(name)"),
  ]);
  if (countries.error || universities.error || programmes.error) throw new Error("Could not load the catalogue");
  return {
    countries: countries.data.map((c) => ({ id: c.id, label: c.name })),
    universities: universities.data.map((u) => ({ id: u.id, label: u.name })),
    programmes: programmes.data
      .map((p) => ({ id: p.id, label: `${p.university.name} – ${p.name}` }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
});

/** Future confirmed/estimated dates of the user's tracked programmes (not archived), soonest first. */
export const getUpcomingForTracked = cache(async (limit = 6): Promise<UpcomingDate[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("user_programmes").select("programme_id").neq("tracking_status", "ARCHIVED");
  if (error) throw new Error(`Could not load tracked programmes: ${error.message}`);
  if (!data.length) return [];
  const now = new Date().toISOString();
  // The same loader and builder as the reports, read through the user's session.
  const { input } = await loadReport(supabase, { programmeIds: data.map((r) => r.programme_id), periodStart: now, periodEnd: now, generatedAt: now });
  return buildReport(input).upcoming.slice(0, limit);
});
