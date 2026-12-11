/**
 * Background job: re-checks a user's eligibility for every tracked programme
 * (and any programme they asked to check). Rules are read by the AI only when a
 * programme's requirement facts changed; the checks themselves are pure code.
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatJson } from "@/lib/ai/deepseek";
import type { Database, Json } from "@/lib/supabase/database.types";
import { ELIGIBILITY_ENGINE_VERSION, evaluate, type CheckResult, type EligibilityProfile, type RequirementInput } from "./checks";
import { extractRules, REQUIREMENT_KEYS, RULE_PARSER_VERSION, type Rule } from "./rules";

type Db = SupabaseClient<Database>;
export type EligibilityDeps = { db: Db; chat: ChatJson; log: (message: string) => void };

/** A requirement fact as shown next to its results. */
export type RequirementSource = RequirementInput & {
  factId: string;
  academicYear: string;
  /** True when the current cycle has no value and last year's is used. */
  previousCycle: boolean;
  sourceUrl: string | null;
};

export type StoredEvaluation = { results: CheckResult[]; requirements: RequirementSource[] };

const USABLE = new Set(["CONFIRMED", "ESTIMATED", "UNVERIFIED"]);

/** Current requirement facts of a programme's non-EU cycle, falling back to the previous cycle per requirement. */
export async function loadRequirements(db: Db, programmeId: string): Promise<{ name: string; requirements: RequirementSource[] }> {
  const { data: programme, error } = await db
    .from("programmes")
    .select("name, universities!inner(name), admission_cycles(id, academic_year, is_current, applicant_category)")
    .eq("id", programmeId)
    .single();
  if (error) throw new Error(`Could not load programme ${programmeId}: ${error.message}`);

  const cycles = programme.admission_cycles.filter((c) => c.applicant_category === "NON_EU");
  const current = cycles.find((c) => c.is_current) ?? null;
  const previous =
    cycles.filter((c) => !c.is_current && (!current || c.academic_year < current.academic_year)).sort((a, b) => b.academic_year.localeCompare(a.academic_year))[0] ?? null;
  const name = `${programme.universities.name} — ${programme.name}`;
  const cycleIds = [current?.id, previous?.id].filter((id): id is string => Boolean(id));
  if (!cycleIds.length) return { name, requirements: [] };

  const { data: facts, error: factsError } = await db
    .from("admission_facts")
    .select("id, admission_cycle_id, field_key, display_value, status, sources(url)")
    .in("admission_cycle_id", cycleIds)
    .in("field_key", [...REQUIREMENT_KEYS])
    .is("superseded_at", null);
  if (factsError) throw new Error(`Could not load requirements: ${factsError.message}`);

  const requirements: RequirementSource[] = [];
  for (const key of REQUIREMENT_KEYS) {
    const pick = (cycleId: string | undefined) =>
      facts.find((f) => f.admission_cycle_id === cycleId && f.field_key === key && f.display_value?.trim() && USABLE.has(f.status));
    const fact = pick(current?.id) ?? pick(previous?.id);
    if (!fact) continue;
    const fromPrevious = fact.admission_cycle_id !== current?.id;
    requirements.push({
      factKey: key,
      factStatus: fact.status,
      text: fact.display_value!.trim(),
      factId: fact.id,
      academicYear: (fromPrevious ? previous : current)!.academic_year,
      previousCycle: fromPrevious,
      sourceUrl: fact.sources?.url ?? null,
    });
  }
  return { name, requirements };
}

export function rulesHash(factIds: string[]): string {
  return createHash("sha256").update(`${RULE_PARSER_VERSION}|${[...factIds].sort().join(",")}`).digest("hex");
}

/** Stored rules for these fact versions, or new ones read by the AI and stored. */
export async function rulesFor(deps: EligibilityDeps, programmeId: string, name: string, requirements: RequirementSource[]): Promise<{ id: string; rules: Rule[]; read: boolean }> {
  const factIds = requirements.map((r) => r.factId);
  const inputHash = rulesHash(factIds);
  const existing = await deps.db.from("requirement_rules").select("id, rules").eq("programme_id", programmeId).eq("input_hash", inputHash).maybeSingle();
  if (existing.error) throw new Error(`Could not load rules: ${existing.error.message}`);
  if (existing.data) return { id: existing.data.id, rules: existing.data.rules as unknown as Rule[], read: false };

  deps.log(`Reading requirement rules for ${name}`);
  const rules = await extractRules(
    deps.chat,
    name,
    requirements.map(({ factKey, text }) => ({ factKey, text })),
  );
  const inserted = await deps.db
    .from("requirement_rules")
    .upsert(
      { programme_id: programmeId, input_hash: inputHash, fact_ids: factIds, parser_version: RULE_PARSER_VERSION, rules: rules as unknown as NonNullable<Json> },
      { onConflict: "programme_id,input_hash", ignoreDuplicates: true },
    )
    .select("id, rules")
    .maybeSingle();
  if (inserted.error) throw new Error(`Could not store rules: ${inserted.error.message}`);
  if (inserted.data) return { id: inserted.data.id, rules, read: true };
  // Another run stored the same rules first: use those.
  const again = await deps.db.from("requirement_rules").select("id, rules").eq("programme_id", programmeId).eq("input_hash", inputHash).single();
  if (again.error) throw new Error(`Could not load rules: ${again.error.message}`);
  return { id: again.data.id, rules: again.data.rules as unknown as Rule[], read: true };
}

/** The user's current confirmed profile in the shape the checks need, or null. */
export async function loadProfile(db: Db, userId: string): Promise<{ id: string; profile: EligibilityProfile } | null> {
  const { data, error } = await db
    .from("academic_profiles")
    .select("*, academic_courses(name, credits, category, category_confirmed), english_tests(test_type, overall, test_date)")
    .eq("user_id", userId)
    .eq("is_current", true)
    .maybeSingle();
  if (error) throw new Error(`Could not load the profile: ${error.message}`);
  if (!data) return null;
  const { academic_courses, english_tests, ...p } = data;
  return { id: p.id, profile: { ...p, courses: academic_courses, englishTests: english_tests } };
}

export type RefreshSummary = { checked: number; failed: number; aiReads: number };

/** Re-checks every tracked programme of the user, plus programmes they asked to check before. */
export async function refreshEligibility(deps: EligibilityDeps, userId: string, alsoProgrammeIds: string[] = []): Promise<RefreshSummary> {
  const [tracked, previous, current] = await Promise.all([
    deps.db.from("user_programmes").select("programme_id").eq("user_id", userId).neq("tracking_status", "ARCHIVED"),
    deps.db.from("eligibility_evaluations").select("programme_id").eq("user_id", userId),
    loadProfile(deps.db, userId),
  ]);
  if (tracked.error) throw new Error(`Could not load tracked programmes: ${tracked.error.message}`);
  if (previous.error) throw new Error(`Could not load evaluations: ${previous.error.message}`);
  const programmeIds = [...new Set([...tracked.data.map((t) => t.programme_id), ...previous.data.map((e) => e.programme_id), ...alsoProgrammeIds])];

  const summary: RefreshSummary = { checked: 0, failed: 0, aiReads: 0 };
  const queue = [...programmeIds];
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        const { name, requirements } = await loadRequirements(deps.db, id);
        const { id: rulesId, rules, read } = requirements.length ? await rulesFor(deps, id, name, requirements) : { id: null, rules: [], read: false };
        if (read) summary.aiReads++;
        const { overall, results } = evaluate(current?.profile ?? null, requirements, rules);
        const stored: StoredEvaluation = { results, requirements };
        const { error } = await deps.db.from("eligibility_evaluations").upsert(
          {
            user_id: userId,
            programme_id: id,
            profile_id: current?.id ?? null,
            rules_id: rulesId,
            engine_version: ELIGIBILITY_ENGINE_VERSION,
            overall,
            results: stored as unknown as NonNullable<Json>,
            evaluated_at: new Date().toISOString(),
            error: null,
          },
          { onConflict: "user_id,programme_id" },
        );
        if (error) throw new Error(error.message);
        summary.checked++;
      } catch (error) {
        summary.failed++;
        const message = error instanceof Error ? error.message : String(error);
        deps.log(`Eligibility check failed for programme ${id}: ${message}`);
        // Keep the previous result; record that the latest check failed.
        await deps.db
          .from("eligibility_evaluations")
          .upsert({ user_id: userId, programme_id: id, error: "The last check failed; it will be retried." }, { onConflict: "user_id,programme_id" });
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return summary;
}

/** Users who track a programme (for re-checks after its requirements change). */
export async function usersTracking(db: Db, programmeIds: string[]): Promise<string[]> {
  if (!programmeIds.length) return [];
  const { data, error } = await db.from("user_programmes").select("user_id").in("programme_id", programmeIds).neq("tracking_status", "ARCHIVED");
  if (error) throw new Error(`Could not load trackers: ${error.message}`);
  return [...new Set(data.map((d) => d.user_id))];
}
