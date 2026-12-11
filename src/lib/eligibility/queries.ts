import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { OverallStatus } from "./checks";
import type { StoredEvaluation } from "./job";

export type EligibilityView = {
  overall: OverallStatus | null;
  /** True while a requested check has not finished yet. */
  checking: boolean;
  evaluatedAt: string | null;
  error: string | null;
  results: StoredEvaluation["results"];
  requirements: StoredEvaluation["requirements"];
  /** False when the check ran before a profile was confirmed. */
  hasProfile: boolean;
};

/** A check that was requested this long ago and never finished is shown as stale, not "checking". */
const CHECKING_WINDOW_MS = 10 * 60 * 1000;

type Row = {
  programme_id: string;
  overall: OverallStatus | null;
  requested_at: string;
  evaluated_at: string | null;
  error: string | null;
  results?: unknown;
  profile_id: string | null;
};

function toView(row: Row): EligibilityView {
  const stored = (row.results ?? {}) as Partial<StoredEvaluation>;
  const requested = Date.parse(row.requested_at);
  const evaluated = row.evaluated_at ? Date.parse(row.evaluated_at) : 0;
  return {
    overall: row.overall,
    checking: requested > evaluated && Date.now() - requested < CHECKING_WINDOW_MS && !row.error,
    evaluatedAt: row.evaluated_at,
    error: row.error,
    results: stored.results ?? [],
    requirements: stored.requirements ?? [],
    hasProfile: row.profile_id !== null,
  };
}

const COLUMNS = "programme_id, overall, requested_at, evaluated_at, error, results, profile_id";

/** The signed-in user's eligibility for one programme, or null if never checked. */
export async function getEligibility(programmeId: string): Promise<EligibilityView | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("eligibility_evaluations").select(COLUMNS).eq("programme_id", programmeId).maybeSingle();
  if (error) throw new Error(`Could not load eligibility: ${error.message}`);
  return data ? toView(data) : null;
}

export type EligibilityOverviewItem = Pick<EligibilityView, "overall" | "checking" | "error">;

/** Overall status per programme (for the tracker and dashboard). */
export async function getEligibilityOverview(): Promise<Map<string, EligibilityOverviewItem>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("eligibility_evaluations").select("programme_id, overall, requested_at, evaluated_at, error, profile_id");
  if (error) throw new Error(`Could not load eligibility: ${error.message}`);
  return new Map(
    data.map((row) => {
      const v = toView(row);
      return [row.programme_id, { overall: v.overall, checking: v.checking, error: v.error }];
    }),
  );
}
