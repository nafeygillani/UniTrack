/**
 * The only AI-written part of a report: a few "what matters" points on top of
 * the data. It is checked against the same data, and every date it mentions
 * must appear there; otherwise the summary is dropped (the report never
 * depends on it).
 */
import { z } from "zod";
import type { ChatJson, ChatUsage } from "../ai/deepseek";
import type { ReportContent } from "./content";
import { dateKeys } from "./dates";

const MAX_POINTS = 5;

const SummarySchema = z.object({ points: z.array(z.string().trim().min(1)).max(8) });

export type SummaryResult =
  | { summary: string; usage: ChatUsage }
  | { summary: null; reason: string; usage: ChatUsage | null };

// ---------------------------------------------------------------------------

/** What the model sees: only the parts of the report a summary should talk about. */
export function summaryDigest(content: ReportContent) {
  const programmes = content.universities.flatMap((u) => u.programmes.map((p) => ({ ...p, universityName: u.name })));
  return {
    report_date: content.generatedAt.slice(0, 10),
    upcoming_dates: content.upcoming.slice(0, 15).map((u) => ({
      programme: `${u.universityName} – ${u.programmeName}`,
      what: u.label,
      date: u.date,
      days_left: u.daysLeft,
      status: u.status,
    })),
    // Only the intake being applied for; older-cycle corrections would read as current news.
    verified_changes: programmes
      .flatMap((p) =>
        p.changes
          .filter((c) => c.verified && c.academicYear === p.cycle?.academicYear)
          .map((c) => ({
            programme: `${p.universityName} – ${p.name}`,
            what: c.label,
            kind: c.previousValue ? "changed" : "newly found",
            ...(c.previousValue ? { was: c.previousValue } : {}),
            now: c.newValue,
            status: c.newStatus,
          })),
      )
      .slice(0, 30),
    not_yet_announced: programmes
      .flatMap((p) => (p.facts.UNANNOUNCED ?? []).map((f) => ({ programme: `${p.universityName} – ${p.name}`, what: f.label, value: f.value })))
      .slice(0, 15),
    failed_checks: programmes.filter((p) => p.failedChecks.length).map((p) => ({ programme: `${p.universityName} – ${p.name}`, pages: p.failedChecks.length })),
  };
}

const SYSTEM = `You summarise a master's admissions report for an applicant from outside the EU.
Write at most ${MAX_POINTS} short points, most important first: deadlines coming soon, dates that changed or were just published, requirement changes, and pages that could not be checked if they hide something important.
Rules:
- Use only the JSON data given. Never add facts, advice, dates or numbers that are not in it.
- Write dates exactly as in the data (e.g. "15 January 2027"); never infer a year.
- Name programmes as given ("University – Programme").
- Say "estimated" for status ESTIMATED.
- A "newly found" item was not known before: never call it a change.
- If nothing needs attention, return one point saying so.
Answer as JSON: {"points": ["...", "..."]}`;

export async function generateSummary(content: ReportContent, chat: ChatJson): Promise<SummaryResult> {
  const digest = summaryDigest(content);
  if (!digest.upcoming_dates.length && !digest.verified_changes.length && !digest.failed_checks.length) {
    return { summary: null, reason: "Nothing to summarise", usage: null };
  }
  const data = JSON.stringify(digest);
  const { content: raw, usage } = await chat({ system: SYSTEM, user: data, maxTokens: 800 });

  let points: string[];
  try {
    points = SummarySchema.parse(JSON.parse(raw)).points.slice(0, MAX_POINTS);
  } catch {
    return { summary: null, reason: "The model's answer was not valid JSON", usage };
  }
  if (!points.length) return { summary: null, reason: "The model returned no points", usage };

  const allowed = dateKeys(data);
  const unknown = [...dateKeys(points.join("\n"))].filter((key) => !allowed.has(key));
  if (unknown.length) return { summary: null, reason: `Mentions dates not in the report: ${unknown.join(", ")}`, usage };

  return { summary: points.map((p) => `- ${p.replace(/^[-•*]\s*/, "")}`).join("\n"), usage };
}
