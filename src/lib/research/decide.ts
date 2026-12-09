import type { VerificationStatus } from "../domain/verification";

/** What the agent found for one (cycle, field) on one source. */
export type CandidateFact = {
  displayValue: string;
  date: string | null;
  status: Extract<VerificationStatus, "CONFIRMED" | "ESTIMATED" | "UNANNOUNCED" | "UNVERIFIED">;
  sourceId: string;
  /**
   * The model's reading of how this finding relates to the stored value:
   * "same" = same rule in other words, "adds_detail" = everything stored plus
   * more, "partial" = only part of it, another aspect, or vaguer. Dates, when
   * both sides have one, always win over this.
   */
  relation?: "none" | "same" | "adds_detail" | "partial" | "different";
};

/** The fact currently shown for that (cycle, field), if any. */
export type CurrentFact = {
  id: string;
  displayValue: string | null;
  date: string | null;
  status: VerificationStatus;
  sourceId: string | null;
  /** Set when an admin entered the value by hand; the agent never overwrites those. */
  createdBy: string | null;
};

export type Decision =
  | { action: "insert"; significant: true }
  | {
      action: "replace";
      significant: boolean;
      reason: "value_changed" | "status_upgraded" | "status_corrected" | "stronger_evidence" | "adds_detail";
    }
  | { action: "reverify" }
  | { action: "keep"; reason: "weaker_evidence" | "conflict" | "manual_value" | "unverified_noise" | "partial" };

// An official "to be announced" beats an unverified guess but never a real (or estimated) value.
const RANK: Record<VerificationStatus, number> = {
  CONFIRMED: 4,
  ESTIMATED: 3,
  UNANNOUNCED: 2,
  UNVERIFIED: 1,
  FAILED_CHECK: 0,
};

export function normalizeValue(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐-―−]/g, "-")
    .replace(/[.,;:()"'’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sameValue(a: { displayValue: string | null; date: string | null }, b: { displayValue: string | null; date: string | null }): boolean {
  if (a.date && b.date) return a.date === b.date;
  return normalizeValue(a.displayValue) === normalizeValue(b.displayValue);
}

/**
 * Decides what one new finding does to the stored fact. History is never
 * overwritten: "replace" supersedes the old row and logs a change.
 *
 * - Nothing stored yet → insert.
 * - Same value → re-verify, or upgrade the status if the evidence is stronger.
 * - Different value → replace only with evidence at least as strong from the
 *   same page, or stronger evidence from any page. Two official pages that
 *   disagree at the same strength are a conflict: keep the old value and flag it.
 * - The same rule in other words counts as the same value; the same rule with
 *   more details replaces it quietly (not a significant change); a partial or
 *   vaguer statement never replaces it, even a stored unverified value.
 * - Unverified findings never replace anything, and hand-entered values are never touched.
 */
export function decide(candidate: CandidateFact, current: CurrentFact | null): Decision {
  if (!current) return { action: "insert", significant: true };

  const newRank = RANK[candidate.status];
  const oldRank = RANK[current.status];
  const datesDiffer = !!candidate.date && !!current.date && candidate.date !== current.date;
  // The model sometimes calls a shorter, vaguer value "adds_detail"; a value that
  // adds detail cannot be clearly shorter than what it adds to.
  const shorter = normalizeValue(candidate.displayValue).length < normalizeValue(current.displayValue).length * 0.9;
  const relation = datesDiffer ? "different" : candidate.relation === "adds_detail" && shorter ? "partial" : candidate.relation;

  if (sameValue(candidate, current) || relation === "same") {
    if (current.createdBy) return { action: "reverify" };
    if (newRank > oldRank) {
      return { action: "replace", significant: true, reason: "status_upgraded" };
    }
    // The same page now reads its own "to be announced" as unannounced rather than a recurring rule.
    if (candidate.status === "UNANNOUNCED" && current.status === "ESTIMATED" && current.sourceId === candidate.sourceId) {
      return { action: "replace", significant: false, reason: "status_corrected" };
    }
    return newRank === oldRank ? { action: "reverify" } : { action: "keep", reason: "weaker_evidence" };
  }

  if (current.createdBy) return { action: "keep", reason: "manual_value" };
  if (relation === "partial") return { action: "keep", reason: "partial" };
  if (candidate.status === "UNVERIFIED") return { action: "keep", reason: "unverified_noise" };
  if (newRank > oldRank) return { action: "replace", significant: true, reason: "stronger_evidence" };
  if (newRank < oldRank) return { action: "keep", reason: "weaker_evidence" };
  if (relation === "adds_detail") return { action: "replace", significant: false, reason: "adds_detail" };
  if (current.sourceId === candidate.sourceId) return { action: "replace", significant: true, reason: "value_changed" };
  return { action: "keep", reason: "conflict" };
}
