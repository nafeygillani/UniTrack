/**
 * Deterministic eligibility checks: a student's confirmed profile against a
 * programme's requirement rules. No AI here, so the same inputs always give
 * the same result, and every result says how it was reached.
 *
 * "Likely" results rest on a documented estimate (ECTS from credit hours, or a
 * German grade from the modified Bavarian formula); the university decides.
 */
import { coursesEcts, estimateEcts, type EctsEstimate } from "@/lib/documents/ects";
import { COURSE_CATEGORY_LABELS, type CourseCategory, type EnglishTestType } from "@/lib/documents/kinds";
import { CEFR_SOURCES, cefrMinimum, compareToCefr, isNewToeflScale } from "./english";
import { REQUIREMENT_KEYS, SCORED_TESTS, type RequirementKey, type Rule, type ScoredTest } from "./rules";

export const ELIGIBILITY_ENGINE_VERSION = "e1";

export const CHECK_STATUSES = [
  "DOES_NOT_MEET",
  "LIKELY_DOES_NOT_MEET",
  "NEEDS_YOUR_INFO",
  "REQUIRES_VERIFICATION",
  "INFORMATION_UNAVAILABLE",
  "LIKELY_MEETS",
  "MEETS",
  "PROCESS_STEP",
] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];
export type OverallStatus = Exclude<CheckStatus, "PROCESS_STEP">;

/** Modified Bavarian formula, as published by TUM; the minimum pass grade was chosen by the user. */
export const GERMAN_GRADE_SOURCE = {
  url: "https://www.tum.de/en/studies/application/application-info-portal/grade-conversion-formula-for-grades-earned-outside-germany",
  formula: "German grade = 1 + 3 × (best grade − your grade) / (best grade − minimum pass grade)",
  minimumPass: 2.0,
  scale: 4,
} as const;

export type EligibilityProfile = {
  degree_name: string | null;
  university_country: string | null;
  degree_duration_years: number | null;
  cgpa: number | null;
  grading_scale: number | null;
  total_credit_hours: number | null;
  completed_credit_hours: number | null;
  ects_stated: number | null;
  courses: { name: string; credits: number | null; category: CourseCategory; category_confirmed: boolean }[];
  englishTests: { test_type: EnglishTestType; overall: number | null; test_date: string | null }[];
};

export type RequirementInput = {
  factKey: RequirementKey;
  /** Status of the requirement fact in the catalogue (CONFIRMED, ESTIMATED, …). */
  factStatus: string;
  text: string;
};

export type CheckResult = {
  factKey: RequirementKey;
  status: CheckStatus;
  /** One line, e.g. "80% of the maximum grade; needs 75%". */
  summary: string;
  /** How it was worked out, with any estimate and its source. */
  detail: string | null;
  quote: string | null;
  sourceUrl: string | null;
};

export type Evaluation = { overall: OverallStatus; results: CheckResult[] };

const ORDER: OverallStatus[] = [
  "DOES_NOT_MEET",
  "LIKELY_DOES_NOT_MEET",
  "NEEDS_YOUR_INFO",
  "REQUIRES_VERIFICATION",
  "INFORMATION_UNAVAILABLE",
  "LIKELY_MEETS",
  "MEETS",
];

const fmt = (n: number, digits = 2) => String(Math.round(n * 10 ** digits) / 10 ** digits);
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function evaluate(profile: EligibilityProfile | null, requirements: RequirementInput[], rules: Rule[], today = new Date()): Evaluation {
  const results: CheckResult[] = [];
  for (const key of REQUIREMENT_KEYS) {
    const requirement = requirements.find((r) => r.factKey === key);
    if (!requirement) {
      // Tests/interviews are optional to list; missing grade, background or English rules are a gap.
      if (key !== "other_tests") {
        results.push({ factKey: key, status: "INFORMATION_UNAVAILABLE", summary: "Not found on the official pages yet.", detail: null, quote: null, sourceUrl: null });
      }
      continue;
    }
    for (const rule of rules.filter((r) => r.factKey === key)) {
      results.push(profile ? checkRule(rule, profile, today) : needsProfile(rule));
    }
  }
  const statuses = results.map((r) => r.status).filter((s): s is OverallStatus => s !== "PROCESS_STEP");
  const overall = ORDER.find((s) => statuses.includes(s)) ?? "INFORMATION_UNAVAILABLE";
  return { overall, results };
}

/** Estimated ECTS against a minimum; within 5% either way is too close to call. */
const CLOSE_CALL = 0.05;
function estimated(rule: Rule, have: number, need: number, summary: string, detail: string): CheckResult {
  if (Math.abs(have - need) / need < CLOSE_CALL) {
    return result(rule, "REQUIRES_VERIFICATION", `Too close to call with an estimate. ${summary}`, detail);
  }
  return have >= need ? result(rule, "LIKELY_MEETS", summary, detail) : failed(rule, "LIKELY_DOES_NOT_MEET", summary, detail);
}

function needsProfile(rule: Rule): CheckResult {
  if (rule.type === "assessment") return result(rule, "PROCESS_STEP", rule.description);
  return result(rule, "NEEDS_YOUR_INFO", "Add your academic profile in My Documents to check this.");
}

function result(rule: Rule, status: CheckStatus, summary: string, detail: string | null = null, sourceUrl: string | null = null): CheckResult {
  return { factKey: rule.factKey, status, summary, detail, quote: rule.quote, sourceUrl };
}

/** A failed rule that has another way to qualify needs a person to look at the other way. */
function failed(rule: Rule, status: "DOES_NOT_MEET" | "LIKELY_DOES_NOT_MEET", summary: string, detail: string | null, sourceUrl: string | null = null): CheckResult {
  if (rule.alternative) {
    return result(rule, "REQUIRES_VERIFICATION", `${summary} You may still qualify another way: ${rule.alternative}`, detail, sourceUrl);
  }
  return result(rule, status, summary, detail, sourceUrl);
}

export function checkRule(rule: Rule, p: EligibilityProfile, today = new Date()): CheckResult {
  switch (rule.type) {
    case "min_grade_fraction": {
      if (p.cgpa == null || !p.grading_scale) return result(rule, "NEEDS_YOUR_INFO", `Add your CGPA and its scale; needs at least ${pct(rule.fraction)} of the maximum.`);
      const share = p.cgpa / p.grading_scale;
      const summary = `${fmt(p.cgpa)}/${fmt(p.grading_scale)} is ${pct(share)} of the maximum; needs ${pct(rule.fraction)}.`;
      return share + 1e-9 >= rule.fraction ? result(rule, "MEETS", summary) : failed(rule, "DOES_NOT_MEET", summary, null);
    }

    case "min_cgpa": {
      if (rule.country) {
        if (!p.university_country) return result(rule, "NEEDS_YOUR_INFO", `Applies to degrees from ${rule.country}. Add your university's country.`);
        if (!sameCountry(rule.country, p.university_country)) return result(rule, "MEETS", `Applies to degrees from ${rule.country} only, not to yours.`);
      }
      if (p.cgpa == null || !p.grading_scale) return result(rule, "NEEDS_YOUR_INFO", `Add your CGPA; needs ${fmt(rule.min)}/${fmt(rule.scale)}.`);
      if (Math.abs(p.grading_scale - rule.scale) < 1e-9) {
        const summary = `CGPA ${fmt(p.cgpa)}/${fmt(p.grading_scale)}; needs ${fmt(rule.min)}/${fmt(rule.scale)}.`;
        return p.cgpa + 1e-9 >= rule.min ? result(rule, "MEETS", summary) : failed(rule, "DOES_NOT_MEET", summary, null);
      }
      const share = p.cgpa / p.grading_scale;
      const needed = rule.min / rule.scale;
      const summary = `CGPA ${fmt(p.cgpa)}/${fmt(p.grading_scale)} (${pct(share)}); needs ${fmt(rule.min)}/${fmt(rule.scale)} (${pct(needed)}).`;
      const detail = "Different grading scales, compared as a share of the maximum. The university may convert differently.";
      return share + 1e-9 >= needed ? result(rule, "LIKELY_MEETS", summary, detail) : failed(rule, "LIKELY_DOES_NOT_MEET", summary, detail);
    }

    case "german_grade": {
      if (p.cgpa == null || !p.grading_scale) return result(rule, "NEEDS_YOUR_INFO", `Add your CGPA; needs a German grade of ${fmt(rule.max, 1)} or better.`);
      const german = germanGrade(p.cgpa, p.grading_scale);
      if (german == null) {
        return result(rule, "REQUIRES_VERIFICATION", `Needs a German grade of ${fmt(rule.max, 1)} or better; your ${fmt(p.cgpa)}/${fmt(p.grading_scale)} can't be converted without your scale's minimum pass grade.`);
      }
      const summary = `Your CGPA converts to about ${fmt(german, 1)} on the German scale; needs ${fmt(rule.max, 1)} or better (lower is better).`;
      const detail = `${GERMAN_GRADE_SOURCE.formula}: 1 + 3 × (${GERMAN_GRADE_SOURCE.scale} − ${fmt(p.cgpa)}) / (${GERMAN_GRADE_SOURCE.scale} − ${fmt(GERMAN_GRADE_SOURCE.minimumPass, 1)}) = ${fmt(german)}. The minimum pass grade ${fmt(GERMAN_GRADE_SOURCE.minimumPass, 1)} is your setting; uni-assist or the university converts officially.`;
      return german <= rule.max + 1e-9
        ? result(rule, "LIKELY_MEETS", summary, detail, GERMAN_GRADE_SOURCE.url)
        : failed(rule, "LIKELY_DOES_NOT_MEET", summary, detail, GERMAN_GRADE_SOURCE.url);
    }

    case "subject_credits": {
      const estimate = estimateFor(p);
      const subjects = rule.subjects.map((s) => COURSE_CATEGORY_LABELS[s]).join(", ");
      if (!estimate) return result(rule, "NEEDS_YOUR_INFO", `Needs ${fmt(rule.minEcts, 0)} ECTS in ${rule.label}. Add your degree duration and the credit hours it requires, to estimate ECTS.`);
      const counted = p.courses.filter((c) => rule.subjects.includes(c.category) && c.credits);
      const hours = counted.reduce((sum, c) => sum + (c.credits ?? 0), 0);
      const ects = coursesEcts(hours, estimate);
      const unconfirmed = counted.filter((c) => !c.category_confirmed).length;
      const summary = `About ${fmt(ects, 0)} ECTS in ${rule.label} (${fmt(hours, 1)} credit hours, ${counted.length} course${counted.length === 1 ? "" : "s"}); needs ${fmt(rule.minEcts, 0)}.`;
      const detail = [
        `Counted subjects: ${subjects}.`,
        `Estimate: ${estimate.perCreditHour} ECTS per credit hour (60 ECTS per full-time year).`,
        unconfirmed ? `${unconfirmed} of these courses have AI-suggested categories you haven't confirmed.` : null,
        rule.alsoCounts ? `Courses in ${rule.alsoCounts} also count; they are not included above because your course categories can't tell them apart.` : null,
      ]
        .filter(Boolean)
        .join(" ");
      // Short only on the counted subjects: the courses that also count may make up the difference.
      if (rule.alsoCounts && ects < rule.minEcts) return result(rule, "REQUIRES_VERIFICATION", `${summary} Your ${rule.alsoCounts} courses may make up the difference.`, detail);
      return estimated(rule, ects, rule.minEcts, summary, detail);
    }

    case "total_ects": {
      if (p.ects_stated != null) {
        const summary = `${fmt(p.ects_stated, 0)} ECTS stated in your documents; needs ${fmt(rule.minEcts, 0)}.`;
        return p.ects_stated >= rule.minEcts ? result(rule, "MEETS", summary) : failed(rule, "DOES_NOT_MEET", summary, null);
      }
      const estimate = estimateFor(p);
      if (!estimate) return result(rule, "NEEDS_YOUR_INFO", `Needs a ${fmt(rule.minEcts, 0)} ECTS bachelor. Add your degree duration and the credit hours it requires.`);
      const summary = `Your ${fmt(estimate.inputs.years, 1)}-year degree is about ${estimate.totalEcts} ECTS; needs ${fmt(rule.minEcts, 0)}.`;
      const detail = "60 ECTS per full-time year (ECTS Users' Guide). Counts the full degree, including semesters still to come.";
      return estimated(rule, estimate.totalEcts, rule.minEcts, summary, detail);
    }

    case "earned_ects": {
      const estimate = estimateFor(p);
      if (p.completed_credit_hours == null || !estimate) {
        return result(rule, "NEEDS_YOUR_INFO", `Students who haven't graduated need ${fmt(rule.minEcts, 0)} ECTS earned when applying. Add your completed and required credit hours and the degree duration.`);
      }
      const ects = coursesEcts(p.completed_credit_hours, estimate);
      const summary = `About ${fmt(ects, 0)} ECTS earned so far (${fmt(p.completed_credit_hours, 1)} credit hours); students who haven't graduated need ${fmt(rule.minEcts, 0)} when applying.`;
      const detail = `Estimate: ${estimate.perCreditHour} ECTS per credit hour (60 ECTS per full-time year). Counts credits completed by the time you apply.`;
      return estimated(rule, ects, rule.minEcts, summary, detail);
    }

    case "degree_length": {
      if (!p.degree_duration_years) return result(rule, "NEEDS_YOUR_INFO", `Needs a bachelor of at least ${fmt(rule.minYears, 0)} years. Add your degree duration.`);
      const summary = `Your degree takes ${fmt(p.degree_duration_years, 1)} years; needs at least ${fmt(rule.minYears, 0)}${rule.continuous ? ", as one continuous degree" : ""}.`;
      if (p.degree_duration_years + 1e-9 < rule.minYears) return failed(rule, "DOES_NOT_MEET", summary, null);
      return rule.continuous
        ? result(rule, "LIKELY_MEETS", summary, "Your profile doesn't record whether the degree is continuous: a 4-year BS is, a 2-year BSc followed by a 2-year MSc is not.")
        : result(rule, "MEETS", summary);
    }

    case "degree_field": {
      if (!p.degree_name) return result(rule, "NEEDS_YOUR_INFO", `Needs a degree in ${rule.fields.join(", ")}. Add your degree name.`);
      const degree = ` ${normalize(p.degree_name)} `;
      const named = rule.fields.find((f) => normalize(f) && degree.includes(` ${normalize(f)} `));
      if (named) return result(rule, "MEETS", `${p.degree_name} is in ${named}.`);
      const main = mainSubject(p);
      const summary = `Needs a degree in ${rule.fields.join(", ")}; yours is ${p.degree_name}.`;
      const areas = main === "COMPUTER_SCIENCE" ? CS_GROUP : main ? [main] : [];
      if (main && rule.subjects.some((s) => areas.includes(s))) {
        return result(rule, "LIKELY_MEETS", summary, `Most of your credits are in ${COURSE_CATEGORY_LABELS[main]}, a required area. The university judges whether the field is close enough.`);
      }
      return result(rule, "REQUIRES_VERIFICATION", summary, "The university decides whether your field counts as related.");
    }

    case "english":
      return checkEnglish(rule, p, today);

    case "assessment":
      return result(rule, "PROCESS_STEP", rule.description);

    case "no_requirement":
      return result(rule, "MEETS", rule.description);

    case "other":
      return result(rule, "REQUIRES_VERIFICATION", rule.description);
  }
}

function checkEnglish(rule: Extract<Rule, { type: "english" }>, p: EligibilityProfile, today: Date): CheckResult {
  const need = englishNeed(rule);
  const outcomes: CheckResult[] = [];

  for (const test of p.englishTests) {
    if (rule.maxAgeYears && test.test_date) {
      const expires = new Date(test.test_date);
      expires.setFullYear(expires.getFullYear() + rule.maxAgeYears);
      if (expires < today) {
        outcomes.push(result(rule, "NEEDS_YOUR_INFO", `Your ${testName(test.test_type)} is older than ${rule.maxAgeYears} years. ${need}`));
        continue;
      }
    }
    if (test.test_type === "MOI") {
      if (rule.moiAccepted === true) outcomes.push(result(rule, "MEETS", "Your medium-of-instruction letter is accepted."));
      else if (rule.moiAccepted === null) outcomes.push(result(rule, "REQUIRES_VERIFICATION", `The requirement doesn't say whether a medium-of-instruction letter counts. ${need}`));
      continue;
    }
    if (!(SCORED_TESTS as readonly string[]).includes(test.test_type) || test.overall == null) continue;
    const type = test.test_type as ScoredTest;
    const score = test.overall;
    const required = rule.tests[type];
    if (required != null) {
      if (type === "TOEFL_IBT" && isNewToeflScale(score) !== isNewToeflScale(required)) {
        outcomes.push(result(rule, "REQUIRES_VERIFICATION", `TOEFL ${fmt(score, 1)} and the required ${fmt(required, 1)} are on different TOEFL scales (1–6 since January 2026, 0–120 before).`, null, CEFR_SOURCES.TOEFL_IBT.url));
        continue;
      }
      const summary = `${testName(type)} ${fmt(score, 1)}; needs ${fmt(required, 1)}.`;
      outcomes.push(score + 1e-9 >= required ? result(rule, "MEETS", summary) : result(rule, "DOES_NOT_MEET", summary));
      continue;
    }
    if (rule.cefr) {
      const level = compareToCefr(type, score, rule.cefr);
      const source = type in CEFR_SOURCES ? CEFR_SOURCES[type as keyof typeof CEFR_SOURCES] : null;
      if (!level || !source) {
        outcomes.push(result(rule, "REQUIRES_VERIFICATION", `Needs ${rule.cefr}; check with the university how your ${testName(type)} ${fmt(score, 1)} counts.`));
        continue;
      }
      const summary = `${testName(type)} ${fmt(score, 1)} ${level === "meets" ? "meets" : level === "borderline" ? "is borderline for" : "is below"} ${rule.cefr}.`;
      const status = level === "meets" ? "MEETS" : level === "borderline" ? "REQUIRES_VERIFICATION" : "DOES_NOT_MEET";
      outcomes.push(result(rule, status, summary, source.note, source.url));
    }
  }

  const best = ["MEETS", "REQUIRES_VERIFICATION", "DOES_NOT_MEET", "NEEDS_YOUR_INFO"].map((s) => outcomes.find((o) => o.status === s)).find(Boolean);
  if (best) return best;
  return result(rule, "NEEDS_YOUR_INFO", `No English result yet. ${need}`, rule.moiAccepted === false ? "A medium-of-instruction letter is not accepted." : null);
}

/** "Needs B2: IELTS 5.5, TOEFL 4 (1–6 scale), PTE 59." or the programme's own scores. */
export function englishNeed(rule: Extract<Rule, { type: "english" }>): string {
  const moi = rule.moiAccepted ? " A degree taught in English (medium-of-instruction letter) is also accepted." : "";
  const scores = Object.entries(rule.tests).map(([test, score]) => `${testName(test as ScoredTest)} ${fmt(score!, 1)}`);
  if (scores.length) return `Needs ${scores.join(", ")}${rule.cefr ? ` (${rule.cefr})` : ""}.${moi}`;
  if (rule.cefr) {
    const level = rule.cefr;
    const equivalents = (["IELTS", "TOEFL_IBT", "PTE"] as const)
      .map((t) => {
        const band = cefrMinimum(t, level);
        return band ? `${testName(t)} ${fmt(band.min, 1)}${t === "TOEFL_IBT" ? " (1–6 scale)" : ""}` : null;
      })
      .filter(Boolean);
    return `Needs ${level}${equivalents.length ? `, e.g. ${equivalents.join(", ")}` : ""}.${moi}`;
  }
  return rule.moiAccepted ? "A medium-of-instruction letter is accepted." : "Needs proof of English.";
}

function testName(type: EnglishTestType | ScoredTest): string {
  return type === "TOEFL_IBT" ? "TOEFL iBT" : type === "MOI" ? "MOI letter" : type === "DUOLINGO" ? "Duolingo" : type === "CAMBRIDGE" ? "Cambridge" : type;
}

/** Null unless the scale is 4 (the minimum pass grade 2.0 was set for a 4-point CGPA). */
export function germanGrade(cgpa: number, scale: number): number | null {
  if (Math.abs(scale - GERMAN_GRADE_SOURCE.scale) > 1e-9) return null;
  const grade = 1 + (3 * (scale - cgpa)) / (scale - GERMAN_GRADE_SOURCE.minimumPass);
  return Math.min(4, Math.max(1, grade));
}

function estimateFor(p: EligibilityProfile): EctsEstimate | null {
  return estimateEcts(p.degree_duration_years, p.total_credit_hours);
}

const CS_GROUP: CourseCategory[] = ["COMPUTER_SCIENCE", "PROGRAMMING", "DATA_SCIENCE_AI"];
const GENERAL: CourseCategory[] =["OTHER", "SOCIAL_SCIENCES_HUMANITIES", "LANGUAGES_COMMUNICATION", "PROJECT_THESIS"];

/** The subject with the most credit hours, leaving out general education. */
function mainSubject(p: EligibilityProfile): CourseCategory | null {
  const totals = new Map<CourseCategory, number>();
  for (const c of p.courses) if (!GENERAL.includes(c.category)) totals.set(c.category, (totals.get(c.category) ?? 0) + (c.credits ?? 0));
  // Computer science split into three categories still counts as one field.
  const cs = CS_GROUP.reduce((sum, c) => sum + (totals.get(c) ?? 0), 0);
  const best = [...totals.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) return null;
  return cs >= best[1] ? "COMPUTER_SCIENCE" : best[0];
}

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

function sameCountry(a: string, b: string): boolean {
  const x = normalize(a);
  const y = normalize(b);
  return x === y || x.includes(y) || y.includes(x);
}
