/**
 * Reads what a report needs for a set of programmes, with the service-role
 * client (background jobs only). Returns the builder input plus the raw
 * changes the alert rules classify.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { programmeHref } from "../catalogue/href";
import type { VerificationStatus } from "../domain/verification";
import type { Database, Json } from "../supabase/database.types";
import type { AlertChangeInput } from "./alerts";
import type { ReportCycleInput, ReportFactInput, ReportInput, ReportProgrammeInput } from "./content";

type Db = SupabaseClient<Database>;

export type ProgrammeAlertChange = AlertChangeInput & {
  programmeId: string;
  programmeName: string;
  universityName: string;
  academicYear: string;
};

export type LoadedReport = { input: ReportInput; alertChanges: ProgrammeAlertChange[] };

function dateOf(value: Json | null | undefined): string | null {
  if (value && typeof value === "object" && !Array.isArray(value) && typeof value.date === "string") return value.date;
  return null;
}

function check<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`Could not load ${what}: ${result.error.message}`);
  return result.data as T;
}

export async function loadReport(
  db: Db,
  options: { programmeIds: string[]; periodStart: string | null; periodEnd: string; generatedAt: string },
): Promise<LoadedReport> {
  const { programmeIds, periodStart, periodEnd, generatedAt } = options;
  if (!programmeIds.length) return { input: { generatedAt, periodStart, periodEnd, programmes: [] }, alertChanges: [] };

  const programmes = check(
    await db
      .from("programmes")
      .select(
        `id, slug, name, status,
         university:universities!inner(slug, name, country:countries!inner(iso_code, name)),
         admission_cycles(id, academic_year, intake_label, is_current, applicant_category),
         sources(url, label, is_active, last_check_status, last_error, last_successful_check_at)`,
      )
      .in("id", programmeIds),
    "programmes",
  );

  // Current cycle and the one before it, non-EU applicants (as on the programme page).
  const cycleInfo = new Map<string, { programmeId: string; academicYear: string; intakeLabel: string; role: "current" | "previous" }>();
  for (const p of programmes) {
    const cycles = p.admission_cycles.filter((c) => c.applicant_category === "NON_EU");
    const current = cycles.find((c) => c.is_current);
    const previous = cycles
      .filter((c) => !c.is_current && (!current || c.academic_year < current.academic_year))
      .sort((a, b) => b.academic_year.localeCompare(a.academic_year))[0];
    for (const [cycle, role] of [[current, "current"], [previous, "previous"]] as const) {
      if (cycle) cycleInfo.set(cycle.id, { programmeId: p.id, academicYear: cycle.academic_year, intakeLabel: cycle.intake_label, role });
    }
  }
  const cycleIds = [...cycleInfo.keys()];

  const facts = cycleIds.length
    ? check(
        await db
          .from("admission_facts")
          .select("admission_cycle_id, field_key, display_value, value, status, note, verified_at, source:sources(url, label)")
          .in("admission_cycle_id", cycleIds)
          .is("superseded_at", null),
        "facts",
      )
    : [];

  let changeQuery = db
    .from("change_history")
    .select(
      `id, admission_cycle_id, field_key, previous_value, new_value, previous_status, new_status, is_significant, detected_at,
       source:sources(url),
       previous:admission_facts!change_history_previous_fact_id_fkey(value),
       next:admission_facts!change_history_new_fact_id_fkey(value)`,
    )
    .in("admission_cycle_id", cycleIds.length ? cycleIds : ["00000000-0000-0000-0000-000000000000"])
    .lte("detected_at", periodEnd);
  if (periodStart) changeQuery = changeQuery.gt("detected_at", periodStart);
  const changes = check(await changeQuery.order("detected_at"), "changes");

  const factsByCycle = new Map<string, ReportFactInput[]>();
  for (const f of facts) {
    const list = factsByCycle.get(f.admission_cycle_id) ?? [];
    list.push({
      fieldKey: f.field_key,
      value: f.display_value,
      status: f.status as VerificationStatus,
      date: dateOf(f.value),
      note: f.note,
      sourceUrl: f.source?.url ?? null,
      sourceLabel: f.source?.label ?? null,
      verifiedAt: f.verified_at,
    });
    factsByCycle.set(f.admission_cycle_id, list);
  }

  const byId = new Map(programmes.map((p) => [p.id, p]));
  const changesByProgramme = new Map<string, ReportProgrammeInput["changes"]>();
  const alertChanges: ProgrammeAlertChange[] = [];
  for (const c of changes) {
    const cycle = cycleInfo.get(c.admission_cycle_id);
    const programme = cycle && byId.get(cycle.programmeId);
    if (!cycle || !programme) continue;
    const list = changesByProgramme.get(programme.id) ?? [];
    list.push({
      fieldKey: c.field_key,
      academicYear: cycle.academicYear,
      previousValue: c.previous_value,
      newValue: c.new_value,
      previousStatus: c.previous_status as VerificationStatus | null,
      newStatus: c.new_status as VerificationStatus | null,
      detectedAt: c.detected_at,
      sourceUrl: c.source?.url ?? null,
    });
    changesByProgramme.set(programme.id, list);
    alertChanges.push({
      id: c.id,
      fieldKey: c.field_key,
      isCurrentCycle: cycle.role === "current",
      previousValue: c.previous_value,
      newValue: c.new_value,
      previousStatus: c.previous_status as VerificationStatus | null,
      newStatus: c.new_status as VerificationStatus | null,
      previousDate: dateOf(c.previous?.value),
      newDate: dateOf(c.next?.value),
      significant: c.is_significant,
      programmeId: programme.id,
      programmeName: programme.name,
      universityName: programme.university.name,
      academicYear: cycle.academicYear,
    });
  }

  const cycleFor = (programmeId: string, role: "current" | "previous"): ReportCycleInput | null => {
    for (const [id, info] of cycleInfo) {
      if (info.programmeId === programmeId && info.role === role) {
        return { academicYear: info.academicYear, intakeLabel: info.intakeLabel, facts: factsByCycle.get(id) ?? [] };
      }
    }
    return null;
  };

  const input: ReportInput = {
    generatedAt,
    periodStart,
    periodEnd,
    programmes: programmes.map((p) => ({
      id: p.id,
      name: p.name,
      href: programmeHref(p.university.country.iso_code, p.university.slug, p.slug),
      listingVerified: p.status !== "UNVERIFIED",
      universityName: p.university.name,
      countryName: p.university.country.name,
      currentCycle: cycleFor(p.id, "current"),
      previousCycle: cycleFor(p.id, "previous"),
      changes: changesByProgramme.get(p.id) ?? [],
      sources: p.sources
        .filter((s) => s.is_active)
        .map((s) => ({ url: s.url, label: s.label, lastCheckStatus: s.last_check_status, lastError: s.last_error, lastSuccessfulCheckAt: s.last_successful_check_at })),
    })),
  };
  return { input, alertChanges };
}
