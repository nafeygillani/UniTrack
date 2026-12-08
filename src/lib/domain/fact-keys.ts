/**
 * The admission facts UniTrack tracks per programme and admission cycle.
 * Every stored fact uses one of these keys (admission_facts.field_key), so the
 * research agent, the detail page and reports all speak the same vocabulary.
 */
export type FactGroup = "deadlines" | "requirements" | "process" | "costs";

export const FACT_GROUP_LABELS: Record<FactGroup, string> = {
  deadlines: "Dates & deadlines",
  requirements: "Entry requirements",
  process: "Application process",
  costs: "Costs & places",
};

export const FACT_GROUP_ORDER: FactGroup[] = ["deadlines", "requirements", "process", "costs"];

/** ISO country codes a key applies to; omitted = every country. */
type CountryScope = readonly string[] | undefined;

export type FactKeyDefinition = {
  key: string;
  label: string;
  group: FactGroup;
  description: string;
  countries?: CountryScope;
};

export const FACT_KEYS = [
  // Dates & deadlines
  {
    key: "application_open",
    label: "Applications open",
    group: "deadlines",
    description: "When the application portal opens for this intake.",
  },
  {
    key: "application_deadline_non_eu",
    label: "Deadline (non-EU applicants)",
    group: "deadlines",
    description: "Last day for non-EU applicants living abroad to submit the application.",
  },
  {
    key: "application_deadline_eu",
    label: "Deadline (EU applicants)",
    group: "deadlines",
    description: "Last day for EU or EU-equivalent applicants.",
  },
  {
    key: "universitaly_preenrolment_deadline",
    label: "Universitaly pre-enrolment",
    group: "deadlines",
    description: "Deadline to submit the Universitaly pre-enrolment needed for the study visa.",
    countries: ["IT"],
  },
  {
    key: "visa_application_deadline",
    label: "Study visa application",
    group: "deadlines",
    description: "Last day to apply for the student visa for this intake.",
  },
  {
    key: "results_date",
    label: "Results published",
    group: "deadlines",
    description: "When admission decisions are announced.",
  },
  {
    key: "programme_start",
    label: "Programme starts",
    group: "deadlines",
    description: "Start of lectures or of the semester.",
  },
  // Entry requirements
  {
    key: "gpa_requirement",
    label: "Grade / GPA requirement",
    group: "requirements",
    description: "Minimum grade, GPA or ranking rule, including country-specific rules.",
  },
  {
    key: "background_requirement",
    label: "Academic background",
    group: "requirements",
    description: "Required degree fields and minimum credits in specific subjects.",
  },
  {
    key: "english_requirement",
    label: "English requirement",
    group: "requirements",
    description: "Accepted tests and minimum scores, or the CEFR level required.",
  },
  {
    key: "other_tests",
    label: "GRE / other tests",
    group: "requirements",
    description: "GRE, GMAT, TOLC or a university's own admission test or interview.",
  },
  // Application process
  {
    key: "application_route",
    label: "How to apply",
    group: "process",
    description: "Portal used (e.g. uni-assist, university portal, DreamApply) and number of calls.",
  },
  {
    key: "uni_assist_vpd",
    label: "uni-assist / VPD",
    group: "process",
    description: "Whether a uni-assist evaluation or preliminary review documentation (VPD) is required.",
    countries: ["DE"],
  },
  {
    key: "required_documents",
    label: "Required documents",
    group: "process",
    description: "Transcripts, CV, motivation letter, references, syllabi and similar.",
  },
  // Costs & places
  {
    key: "application_fee",
    label: "Application fee",
    group: "costs",
    description: "Fee charged to submit an application.",
  },
  {
    key: "tuition_fee",
    label: "Tuition / semester fee",
    group: "costs",
    description: "Tuition or semester contribution for non-EU students.",
  },
  {
    key: "places_non_eu",
    label: "Places for non-EU applicants",
    group: "costs",
    description: "Number of places reserved for non-EU applicants, if limited.",
  },
] as const satisfies readonly FactKeyDefinition[];

export type FactKey = (typeof FACT_KEYS)[number]["key"];

const BY_KEY = new Map<string, FactKeyDefinition>(FACT_KEYS.map((d) => [d.key, d]));

export function getFactKey(key: string): FactKeyDefinition | undefined {
  return BY_KEY.get(key);
}

export function isFactKey(key: string): key is FactKey {
  return BY_KEY.has(key);
}

/** Keys that apply to a programme in the given country, in display order. */
export function factKeysForCountry(isoCode: string): FactKeyDefinition[] {
  const code = isoCode.toUpperCase();
  return FACT_KEYS.filter((d: FactKeyDefinition) => !d.countries || d.countries.includes(code));
}

/** The single most important date to surface in lists (e.g. My Tracker). */
export const HEADLINE_FACT_KEY: FactKey = "application_deadline_non_eu";
