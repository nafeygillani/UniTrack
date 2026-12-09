import { describe, expect, it } from "vitest";
import type { ChatJson } from "../ai/deepseek";
import { buildReport, type ReportProgrammeInput } from "./content";
import { dateKeys } from "./dates";
import { generateSummary } from "./summary";

describe("dateKeys", () => {
  it("reads full dates in the common written forms", () => {
    for (const text of ["15 January 2027", "15th Jan. 2027", "January 15, 2027", "Jan 15 2027", "2027-01-15", "15 of January 2027"]) {
      expect([...dateKeys(text)].sort(), text).toEqual(["01-15", "2027-01", "2027-01-15"]);
    }
  });

  it("reads day-month and month-year mentions", () => {
    expect([...dateKeys("opens on 1 March each year")]).toEqual(["03-01"]);
    expect([...dateKeys("results in March 2027")]).toEqual(["2027-03"]);
  });

  it("ignores plain numbers and years", () => {
    expect(dateKeys("IELTS 6.5, 120 ECTS, 50 places in 2027/28").size).toBe(0);
  });
});

const programme: ReportProgrammeInput = {
  id: "p1",
  name: "Artificial Intelligence",
  href: "/x",
  listingVerified: true,
  universityName: "University of Bonn",
  countryName: "Germany",
  currentCycle: {
    academicYear: "2027/28",
    intakeLabel: "Winter Semester 2027/28",
    facts: [
      { fieldKey: "application_deadline_non_eu", value: "15 January 2027", status: "CONFIRMED", date: "2027-01-15", note: null, sourceUrl: null, sourceLabel: null, verifiedAt: null },
    ],
  },
  previousCycle: null,
  changes: [
    { fieldKey: "application_deadline_non_eu", academicYear: "2027/28", previousValue: "31 January 2027", newValue: "15 January 2027", previousStatus: "CONFIRMED", newStatus: "CONFIRMED", detectedAt: "2026-12-10T05:00:00Z", sourceUrl: null },
  ],
  sources: [],
};
const report = buildReport({ generatedAt: "2026-12-10T06:00:00Z", periodStart: null, periodEnd: "2026-12-10T06:00:00Z", programmes: [programme] });

const answering = (answer: unknown): ChatJson => async () => ({
  content: typeof answer === "string" ? answer : JSON.stringify(answer),
  usage: { promptTokens: 100, completionTokens: 20, cacheHitTokens: 0 },
});

describe("generateSummary", () => {
  it("keeps points whose dates are all in the report", async () => {
    const result = await generateSummary(
      report,
      answering({ points: ["University of Bonn – Artificial Intelligence: the non-EU deadline moved from 31 January 2027 to 15 January 2027 (36 days left)."] }),
    );
    expect(result.summary).toBe(
      "- University of Bonn – Artificial Intelligence: the non-EU deadline moved from 31 January 2027 to 15 January 2027 (36 days left).",
    );
  });

  it("drops the whole summary when a point mentions a date not in the report", async () => {
    const result = await generateSummary(report, answering({ points: ["Deadline is 15 January 2027.", "Results come on 1 March 2027."] }));
    expect(result).toMatchObject({ summary: null, reason: "Mentions dates not in the report: 2027-03-01, 03-01, 2027-03" });
  });

  it("drops invalid answers", async () => {
    expect((await generateSummary(report, answering("not json"))).summary).toBeNull();
    expect((await generateSummary(report, answering({ points: [] }))).summary).toBeNull();
  });

  it("does not call the model when there is nothing to summarise", async () => {
    const empty = buildReport({ generatedAt: "2026-12-10T06:00:00Z", periodStart: null, periodEnd: "2026-12-10T06:00:00Z", programmes: [] });
    const result = await generateSummary(empty, () => {
      throw new Error("should not be called");
    });
    expect(result).toEqual({ summary: null, reason: "Nothing to summarise", usage: null });
  });
});
