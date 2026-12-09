/**
 * Builds a report from stored facts only: nothing in it is written by a model.
 * The result is saved as reports.content (JSON) and rendered by the report
 * page and the email digest. Pure, so it is unit-tested with fixtures.
 */
import { FACT_KEYS, getFactKey } from "../domain/fact-keys";
import type { VerificationStatus } from "../domain/verification";

export const REPORT_VERSION = 1;

/** Statuses that mean the agent found the statement on an official page. */
export const VERIFIED_STATUSES: readonly VerificationStatus[] = ["CONFIRMED", "ESTIMATED", "UNANNOUNCED"];
/** Order of the status buckets in a programme section. */
export const STATUS_ORDER: readonly VerificationStatus[] = ["CONFIRMED", "ESTIMATED", "UNANNOUNCED", "UNVERIFIED", "FAILED_CHECK"];

// ---------------------------------------------------------------------------
// Input: what the loader reads from the database
// ---------------------------------------------------------------------------

export type ReportFactInput = {
  fieldKey: string;
  value: string | null;
  status: VerificationStatus;
  /** The deciding date (YYYY-MM-DD) when the fact is one dated deadline. */
  date: string | null;
  note: string | null;
  sourceUrl: string | null;
  sourceLabel: string | null;
  verifiedAt: string | null;
};

export type ReportCycleInput = { academicYear: string; intakeLabel: string; facts: ReportFactInput[] };

export type ReportChangeInput = {
  fieldKey: string;
  academicYear: string;
  previousValue: string | null;
  newValue: string | null;
  previousStatus: VerificationStatus | null;
  newStatus: VerificationStatus | null;
  detectedAt: string;
  sourceUrl: string | null;
};

export type ReportSourceInput = {
  url: string;
  label: string | null;
  lastCheckStatus: "SUCCESS" | "FAILED" | "PENDING" | string;
  lastError: string | null;
  lastSuccessfulCheckAt: string | null;
};

export type ReportProgrammeInput = {
  id: string;
  name: string;
  href: string;
  listingVerified: boolean;
  universityName: string;
  countryName: string;
  currentCycle: ReportCycleInput | null;
  previousCycle: ReportCycleInput | null;
  /** Changes detected in the report period, any cycle. */
  changes: ReportChangeInput[];
  /** Active sources only. */
  sources: ReportSourceInput[];
};

export type ReportInput = {
  generatedAt: string;
  /** Changes after this moment are included; null = no change section limit. */
  periodStart: string | null;
  periodEnd: string;
  programmes: ReportProgrammeInput[];
};

// ---------------------------------------------------------------------------
// Output: reports.content
// ---------------------------------------------------------------------------

export type FactLine = {
  fieldKey: string;
  label: string;
  value: string;
  status: VerificationStatus;
  date: string | null;
  note: string | null;
  sourceUrl: string | null;
  sourceLabel: string | null;
  verifiedAt: string | null;
};

export type ChangeLine = Omit<ReportChangeInput, "fieldKey"> & { fieldKey: string; label: string; verified: boolean };

export type FailedCheck = { url: string; label: string | null; error: string | null; lastSuccessfulCheckAt: string | null };

export type ProgrammeSection = {
  id: string;
  name: string;
  href: string;
  listingVerified: boolean;
  cycle: { academicYear: string; intakeLabel: string } | null;
  /** Current-cycle facts grouped by status, each group in the standard field order. */
  facts: Partial<Record<VerificationStatus, FactLine[]>>;
  /** Previous-cycle dates, shown as a guide and always labelled with their year. */
  previousCycle: { academicYear: string; dates: FactLine[] } | null;
  changes: ChangeLine[];
  /** True when no change in the period was found on an official page. */
  noVerifiedChanges: boolean;
  failedChecks: FailedCheck[];
  sources: { url: string; label: string | null }[];
  /** Most recent moment any current fact was confirmed on its page. */
  lastVerifiedAt: string | null;
};

export type UniversitySection = { name: string; countryName: string; programmes: ProgrammeSection[] };

export type UpcomingDate = {
  programmeId: string;
  programmeName: string;
  universityName: string;
  href: string;
  fieldKey: string;
  label: string;
  date: string;
  status: VerificationStatus;
  daysLeft: number;
};

export type ReportContent = {
  version: typeof REPORT_VERSION;
  generatedAt: string;
  periodStart: string | null;
  periodEnd: string;
  totals: { programmes: number; changes: number; verifiedChanges: number; failedChecks: number; upcomingDates: number };
  /** Future current-cycle dates (confirmed or estimated), soonest first. */
  upcoming: UpcomingDate[];
  universities: UniversitySection[];
};

// ---------------------------------------------------------------------------

const KEY_ORDER = new Map<string, number>(FACT_KEYS.map((k, i) => [k.key, i]));
const byFieldOrder = (a: { fieldKey: string }, b: { fieldKey: string }) =>
  (KEY_ORDER.get(a.fieldKey) ?? 999) - (KEY_ORDER.get(b.fieldKey) ?? 999);

export function fieldLabel(fieldKey: string): string {
  return getFactKey(fieldKey)?.label ?? fieldKey.replace(/_/g, " ");
}

export function isDateField(fieldKey: string): boolean {
  return getFactKey(fieldKey)?.group === "deadlines";
}

/** Whole days from the report day to a YYYY-MM-DD date (negative = past), in UTC. */
export function daysUntil(date: string, from: string): number {
  const day = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  return Math.round((day(date) - day(from)) / 86_400_000);
}

function toLine(fact: ReportFactInput): FactLine | null {
  if (!fact.value) return null;
  return {
    fieldKey: fact.fieldKey,
    label: fieldLabel(fact.fieldKey),
    value: fact.value,
    status: fact.status,
    date: fact.date,
    note: fact.note,
    sourceUrl: fact.sourceUrl,
    sourceLabel: fact.sourceLabel,
    verifiedAt: fact.verifiedAt,
  };
}

function programmeSection(p: ReportProgrammeInput): ProgrammeSection {
  const lines = (p.currentCycle?.facts ?? []).map(toLine).filter((l): l is FactLine => l !== null).sort(byFieldOrder);
  const facts: Partial<Record<VerificationStatus, FactLine[]>> = {};
  for (const status of STATUS_ORDER) {
    const group = lines.filter((l) => l.status === status);
    if (group.length) facts[status] = group;
  }

  const previousDates = (p.previousCycle?.facts ?? [])
    .filter((f) => isDateField(f.fieldKey) && VERIFIED_STATUSES.includes(f.status))
    .map(toLine)
    .filter((l): l is FactLine => l !== null)
    .sort(byFieldOrder);

  const changes: ChangeLine[] = p.changes
    .map((c) => ({ ...c, label: fieldLabel(c.fieldKey), verified: c.newStatus !== null && VERIFIED_STATUSES.includes(c.newStatus) }))
    .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt) || byFieldOrder(a, b));

  const verifiedAt = lines.map((l) => l.verifiedAt).filter((v): v is string => !!v).sort();

  return {
    id: p.id,
    name: p.name,
    href: p.href,
    listingVerified: p.listingVerified,
    cycle: p.currentCycle ? { academicYear: p.currentCycle.academicYear, intakeLabel: p.currentCycle.intakeLabel } : null,
    facts,
    previousCycle: p.previousCycle && previousDates.length ? { academicYear: p.previousCycle.academicYear, dates: previousDates } : null,
    changes,
    noVerifiedChanges: !changes.some((c) => c.verified),
    failedChecks: p.sources
      .filter((s) => s.lastCheckStatus === "FAILED")
      .map((s) => ({ url: s.url, label: s.label, error: s.lastError, lastSuccessfulCheckAt: s.lastSuccessfulCheckAt })),
    sources: p.sources.map((s) => ({ url: s.url, label: s.label })),
    lastVerifiedAt: verifiedAt.at(-1) ?? null,
  };
}

export function buildReport(input: ReportInput): ReportContent {
  const universities = new Map<string, UniversitySection>();
  const upcoming: UpcomingDate[] = [];

  const programmes = [...input.programmes].sort(
    (a, b) => a.countryName.localeCompare(b.countryName) || a.universityName.localeCompare(b.universityName) || a.name.localeCompare(b.name),
  );
  for (const p of programmes) {
    const key = `${p.countryName}|${p.universityName}`;
    const section = universities.get(key) ?? { name: p.universityName, countryName: p.countryName, programmes: [] };
    section.programmes.push(programmeSection(p));
    universities.set(key, section);

    for (const fact of p.currentCycle?.facts ?? []) {
      if (!fact.date || !isDateField(fact.fieldKey) || !(fact.status === "CONFIRMED" || fact.status === "ESTIMATED")) continue;
      const daysLeft = daysUntil(fact.date, input.generatedAt);
      if (daysLeft < 0) continue;
      upcoming.push({
        programmeId: p.id,
        programmeName: p.name,
        universityName: p.universityName,
        href: p.href,
        fieldKey: fact.fieldKey,
        label: fieldLabel(fact.fieldKey),
        date: fact.date,
        status: fact.status,
        daysLeft,
      });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || a.programmeName.localeCompare(b.programmeName));

  const sections = [...universities.values()];
  const allProgrammes = sections.flatMap((u) => u.programmes);
  return {
    version: REPORT_VERSION,
    generatedAt: input.generatedAt,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    totals: {
      programmes: allProgrammes.length,
      changes: allProgrammes.reduce((n, p) => n + p.changes.length, 0),
      verifiedChanges: allProgrammes.reduce((n, p) => n + p.changes.filter((c) => c.verified).length, 0),
      failedChecks: allProgrammes.reduce((n, p) => n + p.failedChecks.length, 0),
      upcomingDates: upcoming.length,
    },
    upcoming,
    universities: sections,
  };
}
