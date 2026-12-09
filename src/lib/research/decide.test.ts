import { describe, expect, it } from "vitest";
import { decide, sameValue, type CandidateFact, type CurrentFact } from "./decide";

const candidate = (over: Partial<CandidateFact> = {}): CandidateFact => ({
  displayValue: "15 January 2027",
  date: "2027-01-15",
  status: "CONFIRMED",
  sourceId: "src-a",
  ...over,
});

const current = (over: Partial<CurrentFact> = {}): CurrentFact => ({
  id: "fact-1",
  displayValue: "15 January 2027",
  date: "2027-01-15",
  status: "CONFIRMED",
  sourceId: "src-a",
  createdBy: null,
  ...over,
});

describe("decide", () => {
  it("inserts when nothing is stored", () => {
    expect(decide(candidate(), null)).toEqual({ action: "insert", significant: true });
  });

  it("re-verifies an unchanged value", () => {
    expect(decide(candidate(), current())).toEqual({ action: "reverify" });
  });

  describe("with the model's relation to the stored value", () => {
    const text = { date: null, status: "ESTIMATED" as const };
    it("treats the same rule in other words as unchanged", () => {
      const result = decide(
        candidate({ ...text, displayValue: "English at CEFR C1", sourceId: "src-b", relation: "same" }),
        current({ ...text, displayValue: "Command of English at CEFR level C1" }),
      );
      expect(result).toEqual({ action: "reverify" });
    });

    it("quietly replaces with a more detailed version from another page", () => {
      const result = decide(
        candidate({ ...text, displayValue: "C1: IELTS 7.0, TOEFL 95", sourceId: "src-b", relation: "adds_detail" }),
        current({ ...text, displayValue: "C1" }),
      );
      expect(result).toEqual({ action: "replace", significant: false, reason: "adds_detail" });
    });

    it("never lets the relation override differing dates or weaker evidence", () => {
      expect(decide(candidate({ date: "2027-01-28", sourceId: "src-b", relation: "same" }), current())).toEqual({
        action: "keep",
        reason: "conflict",
      });
      expect(decide(candidate({ ...text, displayValue: "more", relation: "adds_detail" }), current({ displayValue: "less", date: null }))).toEqual({
        action: "keep",
        reason: "weaker_evidence",
      });
      expect(decide(candidate({ ...text, displayValue: "more", relation: "adds_detail" }), current({ ...text, displayValue: "less", createdBy: "admin" }))).toEqual({
        action: "keep",
        reason: "manual_value",
      });
    });

    it("never replaces a value with a partial or vaguer statement, even an unverified one", () => {
      const result = decide(
        candidate({ ...text, displayValue: "A minimum grade average is required", sourceId: "src-b", relation: "partial" }),
        current({ date: null, status: "UNVERIFIED", sourceId: null, displayValue: "Pakistan: minimum CGPA 3.3/4.0" }),
      );
      expect(result).toEqual({ action: "keep", reason: "partial" });
    });

    it("treats a clearly shorter value labelled adds_detail as partial", () => {
      const result = decide(
        candidate({ ...text, displayValue: "No GRE required", sourceId: "src-b", relation: "adds_detail" }),
        current({ ...text, displayValue: "No entrance test; selection by weighted criteria (GPA 2, mathematics 2, manuscripts 3)" }),
      );
      expect(result).toEqual({ action: "keep", reason: "partial" });
    });
  });

  describe("unannounced", () => {
    const tba = { displayValue: "To be announced", date: null, status: "UNANNOUNCED" as const };

    it("replaces an unverified guess with the official \"to be announced\"", () => {
      expect(decide(candidate({ ...tba, sourceId: "src-b" }), current({ status: "UNVERIFIED", sourceId: null, displayValue: "Around mid-January" }))).toEqual({
        action: "replace",
        significant: true,
        reason: "stronger_evidence",
      });
    });

    it("never replaces a real or estimated date", () => {
      expect(decide(candidate({ ...tba, sourceId: "src-b" }), current())).toEqual({ action: "keep", reason: "weaker_evidence" });
      expect(decide(candidate({ ...tba, sourceId: "src-b" }), current({ status: "ESTIMATED", date: null, displayValue: "Every year until 15 July" }))).toEqual({
        action: "keep",
        reason: "weaker_evidence",
      });
    });

    it("is replaced once the date is published", () => {
      expect(decide(candidate(), current({ ...tba }))).toEqual({ action: "replace", significant: true, reason: "stronger_evidence" });
    });

    it("corrects the same page's \"to be announced\" stored as estimated", () => {
      expect(decide(candidate({ ...tba }), current({ ...tba, status: "ESTIMATED" }))).toEqual({
        action: "replace",
        significant: false,
        reason: "status_corrected",
      });
    });
  });

  it("upgrades a seeded UNVERIFIED value once the page confirms it", () => {
    expect(decide(candidate(), current({ status: "UNVERIFIED", sourceId: null }))).toMatchObject({
      action: "replace",
      reason: "status_upgraded",
    });
  });

  it("replaces a changed value from the same page", () => {
    expect(decide(candidate({ displayValue: "1 February 2027", date: "2027-02-01" }), current())).toMatchObject({
      action: "replace",
      reason: "value_changed",
    });
  });

  it("flags a conflict between two confirmed pages instead of picking one", () => {
    expect(
      decide(candidate({ displayValue: "1 February 2027", date: "2027-02-01", sourceId: "src-b" }), current()),
    ).toEqual({ action: "keep", reason: "conflict" });
  });

  it("replaces weaker stored evidence with stronger evidence from another page", () => {
    expect(
      decide(candidate({ displayValue: "1 Feb 2027", date: "2027-02-01", sourceId: "src-b" }), current({ status: "ESTIMATED" })),
    ).toMatchObject({ action: "replace", reason: "stronger_evidence" });
  });

  it("never lets weaker evidence replace a confirmed value", () => {
    expect(decide(candidate({ status: "ESTIMATED", displayValue: "1 Feb", date: null }), current())).toEqual({
      action: "keep",
      reason: "weaker_evidence",
    });
    expect(decide(candidate({ status: "ESTIMATED" }), current())).toEqual({ action: "keep", reason: "weaker_evidence" });
  });

  it("ignores unverified findings that differ from what is stored", () => {
    expect(
      decide(candidate({ status: "UNVERIFIED", displayValue: "1 March 2027", date: "2027-03-01" }), current({ status: "UNVERIFIED" })),
    ).toEqual({ action: "keep", reason: "unverified_noise" });
  });

  it("never touches a value an admin entered by hand", () => {
    expect(decide(candidate({ displayValue: "2 Feb 2027", date: "2027-02-02" }), current({ createdBy: "admin" }))).toEqual({
      action: "keep",
      reason: "manual_value",
    });
    expect(decide(candidate(), current({ createdBy: "admin", status: "UNVERIFIED" }))).toEqual({ action: "reverify" });
  });
});

describe("sameValue", () => {
  it("compares dates when both have one, ignoring wording", () => {
    expect(sameValue({ displayValue: "15 Jan 2027", date: "2027-01-15" }, { displayValue: "15 January 2027", date: "2027-01-15" })).toBe(true);
  });

  it("compares text loosely otherwise", () => {
    expect(sameValue({ displayValue: "IELTS 6.5 (no band < 6)", date: null }, { displayValue: "ielts 6 5  no band < 6", date: null })).toBe(true);
    expect(sameValue({ displayValue: "IELTS 6.5", date: null }, { displayValue: "IELTS 7.0", date: null })).toBe(false);
  });
});
