/**
 * Minimum overall scores for each CEFR level, from each test owner's own table.
 * Only used when a programme states a CEFR level (e.g. "B2") instead of scores.
 */
import type { Cefr, ScoredTest } from "./rules";

type Band = { min: number; borderline?: number };

export const CEFR_SOURCES = {
  IELTS: {
    url: "https://ielts.org/organisations/ielts-for-organisations/compare-ielts/ielts-and-the-cefr",
    note: "IELTS: B2 from 5.5, C1 from 7 (6.5 is borderline), C2 from 8.5",
  },
  TOEFL_IBT: {
    url: "https://www.ets.org/toefl/institutions/ibt/score-scale-update.html",
    note: "TOEFL iBT 1–6 scale (tests from 21 January 2026): B1 from 3, B2 from 4, C1 from 5, C2 at 6",
  },
  PTE: {
    url: "https://www.pearsonpte.com/pte-academic/scoring/understand-your-score/",
    note: "PTE Academic: B1 43–58, B2 59–75, C1 76–84, C2 85–90",
  },
} as const;

const TABLE: Partial<Record<ScoredTest, Partial<Record<Cefr, Band>>>> = {
  IELTS: { B1: { min: 4, borderline: 5 }, B2: { min: 5.5 }, C1: { min: 7, borderline: 6.5 }, C2: { min: 8.5, borderline: 8 } },
  TOEFL_IBT: { B1: { min: 3 }, B2: { min: 4 }, C1: { min: 5 }, C2: { min: 6 } },
  PTE: { B1: { min: 43 }, B2: { min: 59 }, C1: { min: 76 }, C2: { min: 85 } },
};

/** The new TOEFL iBT scale runs 1–6; the old one 0–120. */
export const isNewToeflScale = (score: number) => score <= 6;

export function cefrMinimum(test: ScoredTest, level: Cefr): Band | null {
  return TABLE[test]?.[level] ?? null;
}

/** meets / borderline / below, or null when there is no published table for this test (or TOEFL old scale). */
export function compareToCefr(test: ScoredTest, score: number, level: Cefr): "meets" | "borderline" | "below" | null {
  if (test === "TOEFL_IBT" && !isNewToeflScale(score)) return null;
  const band = cefrMinimum(test, level);
  if (!band) return null;
  if (score >= band.min) return "meets";
  if (band.borderline != null && score >= band.borderline) return "borderline";
  return "below";
}
