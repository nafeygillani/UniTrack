import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { HEADLINE_FACT_KEY } from "@/lib/domain/fact-keys";
import type { FactView } from "./facts";

/*
 * Catalogue reads. All go through the user's Supabase session, so RLS applies
 * (signed-in users can read the catalogue; tracked programmes are owner-only).
 * These read request cookies: call them inside a <Suspense> boundary.
 */

export type TrackingStatus = Database["public"]["Enums"]["tracking_status"];

type FactRowWithSource = {
  field_key: string;
  display_value: string | null;
  status: FactView["status"];
  note: string | null;
  evidence_quote: string | null;
  verified_at: string | null;
  retrieved_at: string | null;
  source: { url: string; label: string | null } | null;
};

const FACT_COLUMNS =
  "field_key, display_value, status, note, evidence_quote, verified_at, retrieved_at, source:sources(url, label)";

function toFactView(row: FactRowWithSource): FactView {
  return {
    fieldKey: row.field_key,
    displayValue: row.display_value,
    status: row.status,
    note: row.note,
    evidenceQuote: row.evidence_quote,
    sourceUrl: row.source?.url ?? null,
    sourceLabel: row.source?.label ?? null,
    verifiedAt: row.verified_at,
    retrievedAt: row.retrieved_at,
  };
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not load ${what}: ${error.message}`);
}

async function trackedProgrammeIds(programmeIds: string[]): Promise<Map<string, TrackingStatus>> {
  if (programmeIds.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_programmes")
    .select("programme_id, tracking_status")
    .in("programme_id", programmeIds);
  if (error) fail("tracked programmes", error);
  return new Map(data.map((r) => [r.programme_id, r.tracking_status]));
}

// ---------------------------------------------------------------------------
// Explore: countries → universities → programmes
// ---------------------------------------------------------------------------

export type CountrySummary = {
  isoCode: string;
  name: string;
  isVerified: boolean;
  universityCount: number;
  programmeCount: number;
};

export const listCountries = cache(async (): Promise<CountrySummary[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("countries")
    .select("iso_code, name, is_verified, universities(id, programmes(count))")
    .order("name");
  if (error) fail("countries", error);
  return data.map((c) => ({
    isoCode: c.iso_code,
    name: c.name,
    isVerified: c.is_verified,
    universityCount: c.universities.length,
    programmeCount: c.universities.reduce((sum, u) => sum + (u.programmes[0]?.count ?? 0), 0),
  }));
});

export type UniversitySummary = {
  slug: string;
  name: string;
  shortName: string | null;
  city: string | null;
  isVerified: boolean;
  programmeCount: number;
  programmeNames: string[];
};

export const getCountryWithUniversities = cache(async (isoCode: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("countries")
    .select("iso_code, name, is_verified, universities(slug, name, short_name, city, is_verified, programmes(name))")
    .eq("iso_code", isoCode.toUpperCase())
    .maybeSingle();
  if (error) fail("country", error);
  if (!data) return null;
  const universities: UniversitySummary[] = data.universities
    .map((u) => ({
      slug: u.slug,
      name: u.name,
      shortName: u.short_name,
      city: u.city,
      isVerified: u.is_verified,
      programmeCount: u.programmes.length,
      programmeNames: u.programmes.map((p) => p.name).sort(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { isoCode: data.iso_code, name: data.name, isVerified: data.is_verified, universities };
});

export type ProgrammeSummary = {
  id: string;
  slug: string;
  name: string;
  curriculum: string | null;
  degreeClass: string | null;
  nationalCode: string | null;
  campus: string | null;
  language: string;
  isFullyEnglish: boolean | null;
  fields: string[];
  status: Database["public"]["Enums"]["programme_status"];
  trackingStatus: TrackingStatus | null;
};

export const getUniversityWithProgrammes = cache(async (isoCode: string, universitySlug: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("universities")
    .select(
      "id, slug, name, short_name, city, official_website, description, is_verified, country:countries!inner(iso_code, name), programmes(id, slug, name, curriculum, degree_class, national_code, campus, language, is_fully_english, fields, status)",
    )
    .eq("slug", universitySlug)
    .eq("country.iso_code", isoCode.toUpperCase())
    .maybeSingle();
  if (error) fail("university", error);
  if (!data) return null;

  const tracked = await trackedProgrammeIds(data.programmes.map((p) => p.id));
  const programmes: ProgrammeSummary[] = data.programmes
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      curriculum: p.curriculum,
      degreeClass: p.degree_class,
      nationalCode: p.national_code,
      campus: p.campus,
      language: p.language,
      isFullyEnglish: p.is_fully_english,
      fields: p.fields,
      status: p.status,
      trackingStatus: tracked.get(p.id) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    slug: data.slug,
    name: data.name,
    shortName: data.short_name,
    city: data.city,
    officialWebsite: data.official_website,
    description: data.description,
    isVerified: data.is_verified,
    country: { isoCode: data.country.iso_code, name: data.country.name },
    programmes,
  };
});

// ---------------------------------------------------------------------------
// Programme detail
// ---------------------------------------------------------------------------

export type SourceView = {
  id: string;
  url: string;
  label: string | null;
  sourceType: Database["public"]["Enums"]["source_type"];
  lastCheckedAt: string | null;
  lastCheckStatus: Database["public"]["Enums"]["check_status"];
};

export type CycleView = {
  academicYear: string;
  intakeLabel: string;
  facts: FactView[];
};

export const getProgrammeDetail = cache(
  async (isoCode: string, universitySlug: string, programmeSlug: string) => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("programmes")
      .select(
        `id, slug, name, curriculum, degree_class, national_code, campus, duration_text, ects_total,
         language, is_fully_english, fields, official_url, status, notes, degree_type,
         university:universities!inner(slug, name, short_name, city, official_website, description,
           country:countries!inner(iso_code, name)),
         sources(id, url, label, source_type, last_checked_at, last_check_status),
         admission_cycles(id, academic_year, intake_label, is_current, applicant_category)`,
      )
      .eq("slug", programmeSlug)
      .eq("university.slug", universitySlug)
      .eq("university.country.iso_code", isoCode.toUpperCase())
      .maybeSingle();
    if (error) fail("programme", error);
    if (!data) return null;

    const cycles = data.admission_cycles.filter((c) => c.applicant_category === "NON_EU");
    const currentCycle =
      cycles.find((c) => c.is_current) ?? null;
    const previousCycle =
      cycles
        .filter((c) => !c.is_current && (!currentCycle || c.academic_year < currentCycle.academic_year))
        .sort((a, b) => b.academic_year.localeCompare(a.academic_year))[0] ?? null;

    const cycleIds = [currentCycle?.id, previousCycle?.id].filter((id): id is string => Boolean(id));
    const factsByCycle = new Map<string, FactView[]>();
    if (cycleIds.length > 0) {
      const { data: facts, error: factsError } = await supabase
        .from("admission_facts")
        .select(`admission_cycle_id, ${FACT_COLUMNS}`)
        .in("admission_cycle_id", cycleIds)
        .is("superseded_at", null)
        .returns<(FactRowWithSource & { admission_cycle_id: string })[]>();
      if (factsError) fail("admission facts", factsError);
      for (const f of facts) {
        const list = factsByCycle.get(f.admission_cycle_id) ?? [];
        list.push(toFactView(f));
        factsByCycle.set(f.admission_cycle_id, list);
      }
    }

    const tracked = await trackedProgrammeIds([data.id]);
    const toCycleView = (c: (typeof cycles)[number] | null): CycleView | null =>
      c ? { academicYear: c.academic_year, intakeLabel: c.intake_label, facts: factsByCycle.get(c.id) ?? [] } : null;

    const sources: SourceView[] = data.sources
      .map((s) => ({
        id: s.id,
        url: s.url,
        label: s.label,
        sourceType: s.source_type,
        lastCheckedAt: s.last_checked_at,
        lastCheckStatus: s.last_check_status,
      }))
      .sort((a, b) => (a.sourceType === "PROGRAMME_PAGE" ? -1 : 0) - (b.sourceType === "PROGRAMME_PAGE" ? -1 : 0));

    return {
      id: data.id,
      slug: data.slug,
      name: data.name,
      curriculum: data.curriculum,
      degreeClass: data.degree_class,
      nationalCode: data.national_code,
      campus: data.campus,
      durationText: data.duration_text,
      ectsTotal: data.ects_total,
      language: data.language,
      isFullyEnglish: data.is_fully_english,
      fields: data.fields,
      officialUrl: data.official_url,
      status: data.status,
      notes: data.notes,
      university: {
        slug: data.university.slug,
        name: data.university.name,
        city: data.university.city,
        description: data.university.description,
        officialWebsite: data.university.official_website,
      },
      country: { isoCode: data.university.country.iso_code, name: data.university.country.name },
      sources,
      currentCycle: toCycleView(currentCycle),
      previousCycle: toCycleView(previousCycle),
      trackingStatus: tracked.get(data.id) ?? null,
    };
  },
);

export type ProgrammeDetail = NonNullable<Awaited<ReturnType<typeof getProgrammeDetail>>>;

// ---------------------------------------------------------------------------
// My Tracker
// ---------------------------------------------------------------------------

export type TrackedProgramme = {
  programmeId: string;
  trackingStatus: TrackingStatus;
  addedAt: string;
  name: string;
  curriculum: string | null;
  href: string;
  universityName: string;
  countryName: string;
  countryIso: string;
  headline: FactView | null;
  previousHeadline: FactView | null;
  lastCheckedAt: string | null;
};

export function programmeHref(isoCode: string, universitySlug: string, programmeSlug: string): string {
  return `/explore/${isoCode.toLowerCase()}/${universitySlug}/${programmeSlug}`;
}

export const listTrackedProgrammes = cache(async (): Promise<TrackedProgramme[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_programmes")
    .select(
      `programme_id, tracking_status, added_at,
       programme:programmes!inner(slug, name, curriculum,
         university:universities!inner(slug, name, country:countries!inner(iso_code, name)),
         sources(last_checked_at),
         admission_cycles(id, academic_year, is_current, applicant_category))`,
    )
    .order("added_at", { ascending: false });
  if (error) fail("tracked programmes", error);

  // Headline fact (non-EU deadline) for each programme's current and previous cycle.
  const cycleRole = new Map<string, { programmeId: string; role: "current" | "previous" }>();
  for (const row of data) {
    const cycles = row.programme.admission_cycles.filter((c) => c.applicant_category === "NON_EU");
    const current = cycles.find((c) => c.is_current);
    const previous = cycles
      .filter((c) => !c.is_current && (!current || c.academic_year < current.academic_year))
      .sort((a, b) => b.academic_year.localeCompare(a.academic_year))[0];
    if (current) cycleRole.set(current.id, { programmeId: row.programme_id, role: "current" });
    if (previous) cycleRole.set(previous.id, { programmeId: row.programme_id, role: "previous" });
  }

  const headlines = new Map<string, { current?: FactView; previous?: FactView }>();
  if (cycleRole.size > 0) {
    const { data: facts, error: factsError } = await supabase
      .from("admission_facts")
      .select(`admission_cycle_id, ${FACT_COLUMNS}`)
      .in("admission_cycle_id", [...cycleRole.keys()])
      .eq("field_key", HEADLINE_FACT_KEY)
      .is("superseded_at", null)
      .returns<(FactRowWithSource & { admission_cycle_id: string })[]>();
    if (factsError) fail("deadlines", factsError);
    for (const f of facts) {
      const role = cycleRole.get(f.admission_cycle_id);
      if (!role) continue;
      const entry = headlines.get(role.programmeId) ?? {};
      entry[role.role] = toFactView(f);
      headlines.set(role.programmeId, entry);
    }
  }

  return data.map((row) => {
    const p = row.programme;
    const checked = p.sources
      .map((s) => s.last_checked_at)
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1);
    return {
      programmeId: row.programme_id,
      trackingStatus: row.tracking_status,
      addedAt: row.added_at,
      name: p.name,
      curriculum: p.curriculum,
      href: programmeHref(p.university.country.iso_code, p.university.slug, p.slug),
      universityName: p.university.name,
      countryName: p.university.country.name,
      countryIso: p.university.country.iso_code,
      headline: headlines.get(row.programme_id)?.current ?? null,
      previousHeadline: headlines.get(row.programme_id)?.previous ?? null,
      lastCheckedAt: checked ?? null,
    };
  });
});

export const getDashboardCounts = cache(async () => {
  const supabase = await createClient();
  const [tracked, programmes, countries] = await Promise.all([
    supabase.from("user_programmes").select("id", { count: "exact", head: true }).neq("tracking_status", "ARCHIVED"),
    supabase.from("programmes").select("id", { count: "exact", head: true }),
    supabase.from("countries").select("id", { count: "exact", head: true }),
  ]);
  for (const r of [tracked, programmes, countries]) if (r.error) fail("dashboard counts", r.error);
  return {
    tracked: tracked.count ?? 0,
    programmes: programmes.count ?? 0,
    countries: countries.count ?? 0,
  };
});
