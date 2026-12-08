import { describe, expect, it } from "vitest";
import { buildFactSections, formatDate, hasConfirmedDates, humanizeKey, type FactView } from "./facts";

function fact(fieldKey: string, overrides: Partial<FactView> = {}): FactView {
  return {
    fieldKey,
    displayValue: "value",
    status: "UNVERIFIED",
    note: null,
    evidenceQuote: null,
    sourceUrl: null,
    sourceLabel: null,
    verifiedAt: null,
    retrievedAt: null,
    ...overrides,
  };
}

describe("buildFactSections", () => {
  it("lists every applicable key, filled or not", () => {
    const sections = buildFactSections("IT", [], []);
    const keys = sections.flatMap((s) => s.rows.map((r) => r.definition.key));
    expect(keys).toContain("application_deadline_non_eu");
    expect(keys).toContain("universitaly_preenrolment_deadline");
    expect(keys).not.toContain("uni_assist_vpd");
    expect(sections.flatMap((s) => s.rows).every((r) => r.current === null && r.previous === null)).toBe(true);
  });

  it("pairs current and last-cycle values by key", () => {
    const sections = buildFactSections(
      "DE",
      [fact("application_deadline_non_eu", { displayValue: "15 Jan 2027" })],
      [fact("application_deadline_non_eu", { displayValue: "15 Jan 2026" }), fact("tuition_fee")],
    );
    const rows = sections.flatMap((s) => s.rows);
    const deadline = rows.find((r) => r.definition.key === "application_deadline_non_eu");
    expect(deadline?.current?.displayValue).toBe("15 Jan 2027");
    expect(deadline?.previous?.displayValue).toBe("15 Jan 2026");
    const fee = rows.find((r) => r.definition.key === "tuition_fee");
    expect(fee?.current).toBeNull();
    expect(fee?.previous).not.toBeNull();
  });

  it("keeps facts with unknown keys in an extra section", () => {
    const sections = buildFactSections("IT", [fact("scholarship_deadline")], []);
    const other = sections.find((s) => s.id === "other");
    expect(other?.rows[0].definition.label).toBe("Scholarship deadline");
  });
});

describe("hasConfirmedDates", () => {
  it("needs a confirmed deadline-type fact", () => {
    expect(hasConfirmedDates([fact("application_deadline_non_eu")])).toBe(false);
    expect(hasConfirmedDates([fact("tuition_fee", { status: "CONFIRMED" })])).toBe(false);
    expect(hasConfirmedDates([fact("application_deadline_non_eu", { status: "CONFIRMED" })])).toBe(true);
  });
});

describe("formatting", () => {
  it("formats dates in UTC and tolerates bad input", () => {
    expect(formatDate("2026-12-08T23:30:00Z")).toBe("8 Dec 2026");
    expect(formatDate(null)).toBeNull();
    expect(formatDate("not a date")).toBeNull();
  });

  it("humanizes keys", () => {
    expect(humanizeKey("min_gpa")).toBe("Min gpa");
    expect(humanizeKey("")).toBe("");
  });
});
