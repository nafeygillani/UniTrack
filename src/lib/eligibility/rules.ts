/**
 * Requirement rules: the AI reads a programme's requirement texts (GPA,
 * background, English, tests) and turns them into structured rules that code
 * can check. Every rule carries a quote from the requirement text; a rule whose
 * quote is not in the text is replaced by an "other" rule (checked by a person).
 *
 * Rules are stored per requirement fact version and shared by all users: they
 * describe the programme, never a student.
 */
import { z } from "zod";
import type { ChatJson } from "@/lib/ai/deepseek";
import { COURSE_CATEGORIES } from "@/lib/documents/kinds";
import type { CourseCategory } from "@/lib/documents/kinds";
import { quoteAppearsIn } from "@/lib/research/quote";

export const RULE_PARSER_VERSION = "r4";

export const REQUIREMENT_KEYS = ["gpa_requirement", "background_requirement", "english_requirement", "other_tests"] as const;
export type RequirementKey = (typeof REQUIREMENT_KEYS)[number];

export const CEFR_LEVELS = ["B1", "B2", "C1", "C2"] as const;
export type Cefr = (typeof CEFR_LEVELS)[number];
export const SCORED_TESTS = ["IELTS", "TOEFL_IBT", "PTE", "DUOLINGO", "CAMBRIDGE"] as const;
export type ScoredTest = (typeof SCORED_TESTS)[number];

type Base = {
  /** Which requirement fact this rule comes from. */
  factKey: RequirementKey;
  /** Verbatim from the requirement text. */
  quote: string;
  /** Text of another way to qualify, when the rule is one of several options (e.g. "or ranked in the best 70%"). */
  alternative: string | null;
};

export type Rule = Base &
  (
    | { type: "min_grade_fraction"; fraction: number }
    | { type: "min_cgpa"; min: number; scale: number; country: string | null }
    | { type: "german_grade"; max: number }
    | {
        type: "subject_credits";
        minEcts: number;
        subjects: CourseCategory[];
        label: string;
        /** Part of another area that also counts ("theoretical computer science"); its courses can't be told apart, so they are not counted. */
        alsoCounts?: string | null;
      }
    | { type: "total_ects"; minEcts: number }
    | { type: "earned_ects"; minEcts: number }
    | { type: "degree_length"; minYears: number; continuous: boolean }
    | { type: "degree_field"; fields: string[]; subjects: CourseCategory[] }
    | {
        type: "english";
        cefr: Cefr | null;
        tests: Partial<Record<ScoredTest, number>>;
        moiAccepted: boolean | null;
        maxAgeYears: number | null;
      }
    | { type: "assessment"; kind: "interview" | "test" | "committee" | "other"; description: string }
    | { type: "no_requirement"; description: string }
    | { type: "other"; description: string; /** The AI couldn't parse this requirement (or part of it). */ fallback?: boolean }
  );

export type RequirementText = { factKey: RequirementKey; text: string };

/**
 * Italian scientific-sector codes (SSD) used in credit requirements, mapped to
 * UniTrack course categories. Prefix match, so "MAT/" covers MAT/01–MAT/09.
 */
const SSD_CATEGORIES: [string, CourseCategory[]][] = [
  ["INF/01", ["COMPUTER_SCIENCE", "PROGRAMMING", "DATA_SCIENCE_AI"]],
  ["ING-INF/05", ["COMPUTER_SCIENCE", "PROGRAMMING", "DATA_SCIENCE_AI"]],
  ["ING-INF/", ["ELECTRICAL_ENGINEERING"]],
  ["MAT/06", ["STATISTICS"]],
  ["MAT/", ["MATHEMATICS"]],
  ["SECS-S/", ["STATISTICS"]],
  ["FIS/", ["PHYSICS"]],
  ["SECS-P/", ["ECONOMICS_BUSINESS"]],
  ["ING-IND/35", ["ECONOMICS_BUSINESS"]],
];

export function categoriesForSsd(codes: string[]): CourseCategory[] {
  const out = new Set<CourseCategory>();
  for (const code of codes.flatMap(expandSsd)) {
    // The first (most specific) matching prefix wins: MAT/06 is statistics, other MAT/ codes mathematics.
    const match = SSD_CATEGORIES.find(([prefix]) => code.startsWith(prefix) || (prefix.endsWith("/") && code === prefix.slice(0, -1)));
    match?.[1].forEach((c) => out.add(c));
  }
  return [...out];
}

/** "MAT/01–MAT/09" → MAT/01 … MAT/09; other codes unchanged (upper case, no spaces). */
function expandSsd(raw: string): string[] {
  const code = raw.toUpperCase().replace(/\s+/g, "").replace(/[‐-―−]/g, "-");
  const range = /^([A-Z-]+\/)(\d{2})-(?:[A-Z-]+\/)?(\d{2})$/.exec(code);
  if (!range) return [code];
  const [, prefix, from, to] = range;
  const out: string[] = [];
  for (let n = Number(from); n <= Number(to) && out.length < 30; n++) out.push(`${prefix}${String(n).padStart(2, "0")}`);
  return out.length ? out : [code];
}

const num = z.number().finite().nullable().optional();
const str = z.string().nullable().optional();

const RawRule = z.object({
  fact_key: z.string(),
  type: z.string(),
  quote: str,
  alternative: str,
  fraction: num,
  min: num,
  scale: num,
  country: str,
  max: num,
  min_ects: num,
  subjects: z.array(z.string()).nullable().optional(),
  ssd_codes: z.array(z.string()).nullable().optional(),
  label: str,
  also_counts: str,
  min_years: num,
  continuous: z.boolean().nullable().optional(),
  fields: z.array(z.string()).nullable().optional(),
  cefr: str,
  tests: z.record(z.string(), z.number().finite().nullable()).nullable().optional(),
  moi_accepted: z.boolean().nullable().optional(),
  max_age_years: num,
  kind: str,
  description: str,
});
// Each rule is validated on its own, so one malformed rule can't discard the others.
const ResponseSchema = z.object({ rules: z.array(z.unknown()).max(40) });

/** True for "120 ECTS in computer science", false for "165 ECTS credits in their first-cycle degree". */
export function namesSubject(quote: string): boolean {
  return /\b(?:ECTS|CFU|credits?|credit points|CP)\b[^.;]{0,25}?\bin\s+(?!(?:their|the|your|a|an|total|first|his|her|its|one|order|addition)\b)\p{L}/iu.test(quote);
}

/** True for "three-year university diploma/degree or recognised foreign qualification", false for "Bachelor in Computer Science" or "L-31". */
export function isDegreeTypeOnly(field: string): boolean {
  if (/\b[A-Z]{1,3}-\d{1,3}\b/.test(field) || /\bin\s+(?!(?:the|a|an|their|your|its)\b)\p{L}/iu.test(field)) return false;
  return /\b(degree|diploma|qualification|bachelor\S*|university|regulations?|curricular|requirements?|title)\b/i.test(field);
}

export function buildRulePrompt(programme: string, texts: RequirementText[]): { system: string; user: string } {
  const system = `You turn university admission requirements into structured rules for an eligibility checker.
Use ONLY the requirement texts given. Never add rules from general knowledge. Return JSON only.

Rule types (one JSON object per rule; every rule has "fact_key" = the bracketed key of the requirement text it comes from, exactly one of ${REQUIREMENT_KEYS.join(", ")}; "type"; "quote" = exact words copied from that requirement text, and "alternative" = the text of another way to qualify when the rule is one of several options, else null):
- min_grade_fraction: minimum final grade as a fraction of the maximum, for foreign degrees ("at least 3/4 of the maximum" -> fraction 0.75; "7/10 of the maximum" -> 0.7). If only an Italian /110 mark is given (e.g. 90/110), use fraction = mark/110.
- min_cgpa: a minimum GPA on a stated scale, optionally for one country ("Pakistan: minimum CGPA 3.3/4.0" -> min 3.3, scale 4, country "Pakistan").
- german_grade: a German-scale grade limit, where lower is better ("2.0 or better" -> max 2.0).
- subject_credits: minimum ECTS/CFU in subjects. min_ects; subjects = categories from [${COURSE_CATEGORIES.join(", ")}]; ssd_codes = Italian sector codes as written (e.g. "INF/01", "MAT/01-MAT/09" -> ["MAT/01"...] or "MAT/"); label = short subject name. subjects = only the areas the text names as a whole; a part of another area ("mathematics (incl. theoretical computer science)") goes in also_counts as written ("theoretical computer science") and its category is NOT added to subjects; else also_counts = null. "42 CFU in A, B, C, of which 18 in A" is two rules.
- total_ects: minimum total credits of the whole bachelor (e.g. 210 ECTS). Credits in named subjects ("120 ECTS in computer science/mathematics") are subject_credits, never total_ects.
- earned_ects: minimum credits already earned at application by students who have not graduated yet (e.g. "if still graduating, at least 165 ECTS").
- degree_length: minimum bachelor duration in years; continuous = true only if the text demands a continuous/single-cycle degree.
- degree_field: required degree subject areas, only when the text names them (e.g. "computer science or mathematics", "class L-31"). fields = names as written; subjects = the closest categories from the list above. A reference to regulations or curricular requirements that names no field is "other"; a degree type ("three-year degree or foreign qualification") is not a field and gets no rule.
- english: cefr = minimum CEFR level (B1/B2/C1/C2) or null; tests = minimum scores by test, keys from [${["IELTS", "TOEFL_IBT", "PTE", "DUOLINGO", "CAMBRIDGE"].join(", ")}] (TOEFL internet-based only; Cambridge on the Cambridge English Scale); moi_accepted = true/false if the text says whether a medium-of-instruction letter counts, else null; max_age_years = how old a certificate may be, else null.
- assessment: an interview, test or committee evaluation that is part of admission, or another application step (a form, CV, motivation letter). kind = interview|test|committee|other; description = one short sentence.
- no_requirement: the text says there is no such requirement (e.g. "No minimum GPA requirement"). description = short.
- other: a requirement that is none of the above or cannot be expressed. description = short sentence.

Always include every numeric field of the rule type (e.g. german_grade needs "max").
Rules: only requirements for international/foreign applicants with a bachelor's degree. Skip ranking points, tie-breakers and rules that only apply to Italian or German degrees unless no foreign rule exists. Prefer fewer, precise rules.
- One threshold written on several scales ("85/110 or higher (or average ≥ 3.3/4)") is ONE rule, not alternatives: use the GPA form (min_cgpa) and leave out the /110 form.
- "alternative" is only for a genuinely different way to qualify (e.g. "or ranked among the best 70% of graduates"), copied from the text.
- Leave out conditions for being exempted from an interview or test (e.g. "exemption from interview with 100/110"), including the credits listed for such exemptions: they are not admission requirements.
- English: put all accepted proofs of one requirement into a single english rule. What is NOT accepted (e.g. "Duolingo not accepted") is part of that rule (moi_accepted=false if it is MOI), never a separate rule. A degree taught entirely in English counts as an MOI letter.`;
  const user = `Programme: ${programme}\n\n${texts.map((t) => `[${t.factKey}]\n${t.text}`).join("\n\n")}\n\nReturn {"rules": [...]}`;
  return { system, user };
}

const clean = (value: string | null | undefined) => (value ?? "").trim();

/** Validates the AI output; anything unusable becomes an "other" rule so nothing is silently dropped. */
export function parseRules(raw: string, texts: RequirementText[]): Rule[] {
  const parsed = ResponseSchema.parse(JSON.parse(raw));
  const textOf = new Map(texts.map((t) => [t.factKey, t.text]));
  const rules: Rule[] = [];
  const unusable = new Set<RequirementKey>();

  for (const item of parsed.rules) {
    const checked = RawRule.safeParse(item);
    if (!checked.success) {
      const key = (item as { fact_key?: unknown } | null)?.fact_key;
      if (typeof key === "string" && textOf.has(key as RequirementKey)) unusable.add(key as RequirementKey);
      continue;
    }
    const r = checked.data;
    const quote = clean(r.quote);
    // The quote decides which requirement a rule belongs to; the model's fact_key only breaks ties.
    const matches = texts.filter((t) => quoteAppearsIn(quote, t.text)).map((t) => t.factKey);
    const factKey = matches.includes(r.fact_key as RequirementKey) ? (r.fact_key as RequirementKey) : matches[0];
    if (!factKey) {
      if (textOf.has(r.fact_key as RequirementKey)) unusable.add(r.fact_key as RequirementKey);
      continue;
    }
    // An alternative must come from the requirement text; otherwise only say that one exists.
    const alternative = clean(r.alternative);
    const base: Base = {
      factKey,
      quote,
      alternative: !alternative ? null : quoteAppearsIn(alternative, textOf.get(factKey) ?? "") ? alternative : "another option listed in the requirement",
    };
    const rule = toRule(base, r);
    if (rule) rules.push(rule);
    else unusable.add(factKey);
  }

  // A requirement with an unusable rule, or none at all, is kept as text for a person to check.
  mergeEnglish(rules);
  for (const t of texts) {
    const some = rules.some((r) => r.factKey === t.factKey);
    if (!some) rules.push({ type: "other", factKey: t.factKey, quote: t.text, alternative: null, description: t.text, fallback: true });
    else if (unusable.has(t.factKey)) {
      rules.push({ type: "other", factKey: t.factKey, quote: t.text, alternative: null, description: "Part of this requirement couldn't be checked automatically; read it in full.", fallback: true });
    }
  }
  return rules;
}

/**
 * The English rules of one requirement are ways to prove the same thing, so
 * they become one rule: the lowest CEFR level, the lowest score per test, MOI
 * accepted if any part accepts it, and the most generous certificate age.
 */
function mergeEnglish(rules: Rule[]): void {
  const rank = (level: Cefr | null) => (level ? CEFR_LEVELS.indexOf(level) : Infinity);
  for (const key of REQUIREMENT_KEYS) {
    const english = rules.filter((r): r is Extract<Rule, { type: "english" }> => r.type === "english" && r.factKey === key);
    if (english.length < 2) continue;
    const [first, ...rest] = english;
    for (const other of rest) {
      if (rank(other.cefr) < rank(first.cefr)) first.cefr = other.cefr;
      for (const [test, score] of Object.entries(other.tests) as [ScoredTest, number][]) {
        first.tests[test] = first.tests[test] == null ? score : Math.min(first.tests[test]!, score);
      }
      first.moiAccepted = first.moiAccepted === true || other.moiAccepted === true ? true : first.moiAccepted === false || other.moiAccepted === false ? false : null;
      first.maxAgeYears = first.maxAgeYears == null || other.maxAgeYears == null ? null : Math.max(first.maxAgeYears, other.maxAgeYears);
      if (!first.quote.includes(other.quote)) first.quote = `${first.quote} … ${other.quote}`;
      rules.splice(rules.indexOf(other), 1);
    }
  }
}

/** How many requirements fell back to plain text: fewer is a better reading. */
export function fallbackCount(rules: Rule[]): number {
  return rules.filter((r) => r.type === "other" && r.fallback).length;
}

function toRule(base: Base, r: z.infer<typeof RawRule>): Rule | null {
  const between = (v: number | null | undefined, lo: number, hi: number) => (v != null && v >= lo && v <= hi ? v : null);
  const subjects = (r.subjects ?? []).filter((s): s is CourseCategory => (COURSE_CATEGORIES as string[]).includes(s));
  switch (r.type) {
    case "min_grade_fraction": {
      const fraction = between(r.fraction, 0.3, 1);
      return fraction == null ? null : { ...base, type: "min_grade_fraction", fraction };
    }
    case "min_cgpa": {
      const scale = between(r.scale, 1, 100);
      const min = scale == null ? null : between(r.min, 0, scale);
      return min == null || scale == null ? null : { ...base, type: "min_cgpa", min, scale, country: clean(r.country) || null };
    }
    case "german_grade": {
      // The model sometimes leaves out the number; take it from the quote when exactly one grade is there.
      const inQuote = [...base.quote.matchAll(/(?<![\d.,])([1-4][.,]\d)(?![\d])/g)].map((m) => Number(m[1].replace(",", ".")));
      const max = between(r.max ?? (inQuote.length === 1 ? inQuote[0] : null), 1, 4);
      return max == null ? null : { ...base, type: "german_grade", max };
    }
    case "subject_credits": {
      const minEcts = between(r.min_ects, 1, 180);
      // Sector codes are exact; the model's own categories are only used when there are none.
      const fromCodes = categoriesForSsd(r.ssd_codes ?? []);
      const all = fromCodes.length ? fromCodes : subjects;
      return minEcts == null || !all.length ? null : { ...base, type: "subject_credits", minEcts, subjects: all, label: clean(r.label) || "these subjects", alsoCounts: clean(r.also_counts) || null };
    }
    case "total_ects": {
      // "120 ECTS in computer science" is a subject requirement, not the degree total.
      if (namesSubject(base.quote)) return null;
      const minEcts = between(r.min_ects, 60, 300);
      return minEcts == null ? null : { ...base, type: "total_ects", minEcts };
    }
    case "earned_ects": {
      const minEcts = between(r.min_ects, 30, 300);
      return minEcts == null ? null : { ...base, type: "earned_ects", minEcts };
    }
    case "degree_length": {
      const minYears = between(r.min_years, 2, 6);
      return minYears == null ? null : { ...base, type: "degree_length", minYears, continuous: r.continuous === true };
    }
    case "degree_field": {
      // A degree type ("three-year university diploma/degree") or a pointer to regulations is not a field of study.
      const fields = (r.fields ?? []).map((f) => f.trim()).filter((f) => f && !isDegreeTypeOnly(f));
      return fields.length ? { ...base, type: "degree_field", fields, subjects } : null;
    }
    case "english": {
      const cefr = (CEFR_LEVELS as readonly string[]).includes(clean(r.cefr).toUpperCase()) ? (clean(r.cefr).toUpperCase() as Cefr) : null;
      const tests: Partial<Record<ScoredTest, number>> = {};
      for (const [key, score] of Object.entries(r.tests ?? {})) {
        if ((SCORED_TESTS as readonly string[]).includes(key) && score != null && score > 0) tests[key as ScoredTest] = score;
      }
      if (!cefr && !Object.keys(tests).length && r.moi_accepted == null) return null;
      return { ...base, type: "english", cefr, tests, moiAccepted: r.moi_accepted ?? null, maxAgeYears: between(r.max_age_years, 1, 10) };
    }
    case "assessment": {
      const kind = (["interview", "test", "committee", "other"] as const).find((k) => k === r.kind) ?? "other";
      return { ...base, type: "assessment", kind, description: clean(r.description) || base.quote };
    }
    case "no_requirement":
      return { ...base, type: "no_requirement", description: clean(r.description) || base.quote };
    case "other":
      return { ...base, type: "other", description: clean(r.description) || base.quote };
    default:
      return null;
  }
}

export async function extractRules(chat: ChatJson, programme: string, texts: RequirementText[]): Promise<Rule[]> {
  if (!texts.length) return [];
  const { system, user } = buildRulePrompt(programme, texts);
  let lastError: unknown;
  let best: Rule[] | null = null;
  // A second reading when the first left a requirement unparsed; keep whichever parsed more.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { content } = await chat({ system, user, maxTokens: 4000 });
      const rules = parseRules(content, texts);
      if (!best || fallbackCount(rules) < fallbackCount(best)) best = rules;
      if (fallbackCount(best) === 0) break;
    } catch (error) {
      lastError = error;
    }
  }
  if (best) return best;
  throw lastError;
}
