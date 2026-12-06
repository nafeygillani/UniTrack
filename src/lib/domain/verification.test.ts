import { describe, expect, it } from "vitest";
import {
  VERIFICATION_DESCRIPTIONS,
  VERIFICATION_LABELS,
  VERIFICATION_STATUSES,
  isVerificationStatus,
} from "./verification";

describe("verification statuses", () => {
  it("covers exactly the five spec states", () => {
    expect(VERIFICATION_STATUSES).toEqual([
      "CONFIRMED",
      "ESTIMATED",
      "UNANNOUNCED",
      "UNVERIFIED",
      "FAILED_CHECK",
    ]);
  });

  it("has a label and description for every state", () => {
    for (const status of VERIFICATION_STATUSES) {
      expect(VERIFICATION_LABELS[status]).toBeTruthy();
      expect(VERIFICATION_DESCRIPTIONS[status]).toBeTruthy();
    }
  });

  it("guards unknown values", () => {
    expect(isVerificationStatus("CONFIRMED")).toBe(true);
    expect(isVerificationStatus("confirmed")).toBe(false);
    expect(isVerificationStatus(null)).toBe(false);
  });
});
