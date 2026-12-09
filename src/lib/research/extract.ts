import { z } from "zod";
import type { ChatJson, ChatUsage } from "../ai/deepseek";
import { factKeysForCountry, isFactKey } from "../domain/fact-keys";
import type { PageLink } from "./normalize";

/** Bump when the prompt or schema changes, so unchanged pages are re-read. */
export const EXTRACTOR_VERSION = "x4";

/** Long pages are cut here (about 30k tokens), keeping cost per page around a cent at most. */
const MAX_PAGE_CHARS = 120_000;

export type ExtractionContext = {
  programmeName: string;
  universityName: string;
  countryIso: string;
  countryName: string;
  degreeLabel: string;
  /** e.g. { academicYear: "2027/28", intakeLabel: "Winter Semester 2027/28" } */
  currentCycle: { academicYear: string; intakeLabel: string };
  previousCycle: { academicYear: string; intakeLabel: string } | null;
  pageUrl: string;
  pageTitle: string;
  pageText: string;
  candidateLinks: PageLink[];
  /** Values already stored, so the model reuses their wording when the page still says the same. */
  storedFacts?: { fieldKey: string; academicYear: string; value: string }[];
};

const ExtractedFactSchema = z.object({
  field_key: z.string(),
  academic_year: z.string(),
  value: z.string().trim().min(1).max(600),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  quote: z.string().trim().max(1000).nullish(),
  year_stated: z.boolean().default(true),
  note: z.string().trim().max(400).nullish(),
  /** How the finding relates to the stored value of the same field and year. */
  relation: z.enum(["none", "same", "adds_detail", "partial", "different"]).catch("none").default("none"),
  /** The page says this is not published yet ("to be announced"). */
  unannounced: z.boolean().catch(false).default(false),
});

const ExtractionSchema = z.object({
  page_relevant: z.boolean(),
  facts: z.array(ExtractedFactSchema).max(60).default([]),
  links: z
    .array(z.object({ index: z.number().int().min(1), reason: z.string().max(200).default("") }))
    .max(10)
    .default([]),
});

export type ExtractedFact = z.infer<typeof ExtractedFactSchema>;

export type Extraction = {
  pageRelevant: boolean;
  facts: ExtractedFact[];
  links: { url: string; reason: string }[];
  usage: ChatUsage;
  truncated: boolean;
};

/** When a cycle's intake starts, e.g. "autumn 2027" for 2027/28, or "spring 2028" for a summer semester. */
export function intakeStart(cycle: { academicYear: string; intakeLabel: string }): string {
  const startYear = Number(cycle.academicYear.slice(0, 4));
  return /summer|spring/i.test(cycle.intakeLabel) ? `spring ${startYear + 1}` : `autumn ${startYear}`;
}

/** The day an intake starts: 1 March for a summer semester / spring start, else 1 October. */
function intakeStartDate(cycle: { academicYear: string; intakeLabel: string }): Date {
  const startYear = Number(cycle.academicYear.slice(0, 4));
  return /summer|spring/i.test(cycle.intakeLabel) ? new Date(Date.UTC(startYear + 1, 2, 1)) : new Date(Date.UTC(startYear, 9, 1));
}

/**
 * A yearly date the page states without a year (the model added the year) is the
 * last occurrence in the 12 months before the intake starts. Models tend to pick
 * the next occurrence from today instead, so the year is corrected here, in both
 * the date and the value text.
 */
export function placeRecurringDate<T extends Pick<ExtractedFact, "date" | "quote" | "value">>(
  fact: T,
  cycle: { academicYear: string; intakeLabel: string },
): T {
  if (!fact.date || /\b(19|20)\d{2}\b/.test(fact.quote ?? "")) return fact;
  const start = intakeStartDate(cycle);
  const date = new Date(`${fact.date}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return fact;
  let shift = 0;
  const shifted = (years: number) => new Date(Date.UTC(date.getUTCFullYear() + years, date.getUTCMonth(), date.getUTCDate()));
  while (shifted(shift) >= start) shift--;
  while (shifted(shift + 1) < start) shift++;
  if (shift === 0) return fact;
  const oldYear = String(date.getUTCFullYear());
  const newYear = String(date.getUTCFullYear() + shift);
  return {
    ...fact,
    date: shifted(shift).toISOString().slice(0, 10),
    value: fact.value.replaceAll(oldYear, newYear),
  };
}

export function buildExtractionPrompt(ctx: ExtractionContext): { system: string; user: string; truncated: boolean } {
  const keys = factKeysForCountry(ctx.countryIso)
    .map((d) => `- ${d.key}: ${d.label}. ${d.description}`)
    .join("\n");
  const years = [ctx.currentCycle, ctx.previousCycle]
    .filter((c) => c !== null)
    .map((c) => `"${c.academicYear}" (${c.intakeLabel}, starting in ${intakeStart(c)})`)
    .join(" and ");
  const summerIntake = /summer|spring/i.test(ctx.currentCycle.intakeLabel);
  const intakeExamples = [ctx.currentCycle, ctx.previousCycle]
    .filter((c) => c !== null)
    .map((c) => `an intake starting in ${intakeStart(c)} is "${c.academicYear}"`)
    .join("; ");
  const otherIntakes = summerIntake
    ? "e.g. a winter semester or an autumn/October start"
    : "e.g. a summer semester or a spring/February start";
  const startYear = Number(ctx.currentCycle.academicYear.slice(0, 4));
  const recurringExample = summerIntake
    ? `for an intake starting in spring ${startYear + 1}, "15 October – 15 November" is 15 October – 15 November ${startYear}`
    : `for an intake starting in autumn ${startYear}, "15 January" is 15 January ${startYear} and "15 July" is 15 July ${startYear}`;
  const truncated = ctx.pageText.length > MAX_PAGE_CHARS;
  const pageText = truncated ? ctx.pageText.slice(0, MAX_PAGE_CHARS) : ctx.pageText;
  const links = ctx.candidateLinks.map((l, i) => `${i + 1}. ${l.text || "(no text)"} — ${l.url}`).join("\n");
  const stored = (ctx.storedFacts ?? []).map((f) => `- ${f.fieldKey} (${f.academicYear}): ${f.value}`).join("\n");

  const system = `You read official university web pages and extract admission facts for ONE master's programme, for applicants who are NON-EU citizens applying from abroad (e.g. from Pakistan).

Rules:
- Only report what the page explicitly states. Never guess, infer from other years, or use outside knowledge.
- Every fact needs "quote": text copied EXACTLY, character for character, from the page (one sentence or table row, at most 300 characters). It is checked automatically; a fact whose quote is not on the page is discarded.
- Facts must apply to this programme: either stated for it, or stated for all master's programmes / all international applicants of this university. Skip facts that clearly belong to a different programme, only to EU/EEA applicants (except application_deadline_eu), only to the university's own graduates (e.g. automatic admission for its own bachelor's graduates), or only to holders of a degree from this country.
- "academic_year" must be one of ${years}; those are the only intakes tracked. Map each fact to the intake it is for, by when that intake starts (${intakeExamples}). Facts about an intake starting at another time (${otherIntakes}) belong to NO tracked intake: skip them, even if they fall in the same academic year. Skip other years too.
- If the page gives a recurring rule without naming a year (e.g. "every year until 15 January", or general requirements), use the newest year and set "year_stated": false.
- When you add a year to a recurring date, use its last occurrence BEFORE the intake starts: application periods and deadlines come before the start (${recurringExample}).
- "value": short, clear English (translate German/Italian), keep exact dates, amounts, scores and conditions. Put several calls or rounds in one value (e.g. "1st call: 15 Nov 2026 – 12 Jan 2027; 2nd call: …").
- "date": the single deciding date as YYYY-MM-DD when the fact is one deadline/date with a known year, else null.
- "unannounced": true only when the page explicitly says this information for a tracked intake is not published yet (e.g. "to be announced", "will be published in spring", "dates for 2027/28 are not yet available"). Then "value" is "To be announced", plus when it is expected if the page says so (e.g. "To be announced (expected March 2027)"); "date" is null; "quote" is the sentence saying so. Never use it just because the page does not mention something. Otherwise false.
- "note": optional caveat (e.g. "applies to applicants with foreign degrees").
- "relation": compare with the stored value of the same field_key and academic_year, if one is listed:
  "same" = the page states the same thing, maybe in other words (then reuse the stored wording as "value");
  "adds_detail" = the page states EVERYTHING the stored value says, plus more details;
  "partial" = the page covers only part of the stored value, another aspect of it, or says it more vaguely (e.g. "a minimum grade is required" vs a stored threshold);
  "different" = the page contradicts it (another date, amount or rule);
  "none" = nothing stored.
- One fact per field_key and academic_year; use only these field keys:
${keys}
- "page_relevant": false if the page has nothing about admission to this programme or this university's master's programmes.
- "links": from the numbered candidate list, pick at most 3 same-university links most likely to contain this programme's admission call, deadlines or requirements for non-EU applicants that this page does NOT already state. Give their numbers. Empty if none.

Answer with JSON only, in this shape:
{"page_relevant": true, "facts": [{"field_key": "application_deadline_non_eu", "academic_year": "2027/28", "value": "15 January 2027", "date": "2027-01-15", "quote": "…", "year_stated": true, "note": null, "relation": "none", "unannounced": false}], "links": [{"index": 2, "reason": "Admission call PDF"}]}`;

  const user = `Programme: ${ctx.programmeName} (${ctx.degreeLabel})
University: ${ctx.universityName}, ${ctx.countryName}
Page URL: ${ctx.pageUrl}
Page title: ${ctx.pageTitle || "(none)"}

Values stored so far (may be outdated or wrong; if this page states the same thing, reuse the exact wording):
${stored || "(none)"}

Candidate links:
${links || "(none)"}

Page text${truncated ? " (cut off at the end)" : ""}:
"""
${pageText}
"""`;

  return { system, user, truncated };
}

/**
 * Parses the model's JSON. Drops facts with unknown keys or years outside the
 * two tracked cycles, and keeps one fact per (key, year).
 */
export function parseExtraction(
  raw: string,
  ctx: Pick<ExtractionContext, "countryIso" | "currentCycle" | "previousCycle" | "candidateLinks">,
): Omit<Extraction, "usage" | "truncated"> {
  const parsed = ExtractionSchema.parse(JSON.parse(raw));
  const allowedKeys = new Set(factKeysForCountry(ctx.countryIso).map((d) => d.key));
  const allowedYears = new Set([ctx.currentCycle.academicYear, ctx.previousCycle?.academicYear].filter(Boolean));

  const seen = new Set<string>();
  // A rule stated without a year belongs to the newest cycle, whatever the model chose.
  // Facts with a stated year come first, so they win over a recurring rule for the same field.
  const withYears = parsed.facts
    .map((fact) => (fact.year_stated ? fact : placeRecurringDate({ ...fact, academic_year: ctx.currentCycle.academicYear }, ctx.currentCycle)))
    .sort((a, b) => Number(b.year_stated) - Number(a.year_stated));
  const facts = withYears.filter((fact) => {
    const id = `${fact.field_key}|${fact.academic_year}`;
    if (!isFactKey(fact.field_key) || !allowedKeys.has(fact.field_key)) return false;
    if (!allowedYears.has(fact.academic_year) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  const links = parsed.links
    .map(({ index, reason }) => {
      const link = ctx.candidateLinks[index - 1];
      return link ? { url: link.url, reason } : null;
    })
    .filter((link) => link !== null)
    .slice(0, 3);

  return { pageRelevant: parsed.page_relevant, facts, links };
}

/** Asks the model once; retries once if the answer is not valid JSON in the expected shape. */
export async function extractFacts(ctx: ExtractionContext, chat: ChatJson): Promise<Extraction> {
  const { system, user, truncated } = buildExtractionPrompt(ctx);
  const usage: ChatUsage = { promptTokens: 0, completionTokens: 0, cacheHitTokens: 0 };
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await chat({ system, user });
    usage.promptTokens += result.usage.promptTokens;
    usage.completionTokens += result.usage.completionTokens;
    usage.cacheHitTokens += result.usage.cacheHitTokens;
    try {
      return { ...parseExtraction(result.content, ctx), usage, truncated };
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`The model's answer could not be read: ${lastError instanceof Error ? lastError.message : lastError}`);
}
