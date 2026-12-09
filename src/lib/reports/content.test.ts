import { describe, expect, it } from "vitest";
import { buildReport, daysUntil, type ReportFactInput, type ReportProgrammeInput } from "./content";

const fact = (fieldKey: string, value: string, status: ReportFactInput["status"], date: string | null = null): ReportFactInput => ({
  fieldKey,
  value,
  status,
  date,
  note: null,
  sourceUrl: "https://uni.example/admissions",
  sourceLabel: null,
  verifiedAt: "2026-12-09T05:10:00Z",
});

const programme = (over: Partial<ReportProgrammeInput> = {}): ReportProgrammeInput => ({
  id: "p1",
  name: "Artificial Intelligence",
  href: "/explore/de/bonn/ai",
  listingVerified: true,
  universityName: "University of Bonn",
  countryName: "Germany",
  currentCycle: {
    academicYear: "2027/28",
    intakeLabel: "Winter Semester 2027/28",
    facts: [
      fact("english_requirement", "IELTS 6.5", "CONFIRMED"),
      fact("application_deadline_non_eu", "15 January 2027", "CONFIRMED", "2027-01-15"),
      fact("application_open", "1 November each year", "ESTIMATED", "2026-11-01"),
      fact("results_date", "To be announced", "UNANNOUNCED"),
      fact("gpa_requirement", "Grade 2.5", "UNVERIFIED"),
    ],
  },
  previousCycle: {
    academicYear: "2026/27",
    intakeLabel: "Winter Semester 2026/27",
    facts: [
      fact("application_deadline_non_eu", "15 January 2026", "CONFIRMED", "2026-01-15"),
      fact("english_requirement", "IELTS 6.5", "CONFIRMED"),
      fact("results_date", "March 2026", "UNVERIFIED"),
    ],
  },
  changes: [],
  sources: [
    { url: "https://uni.example/admissions", label: "Admissions", lastCheckStatus: "SUCCESS", lastError: null, lastSuccessfulCheckAt: "2026-12-09T05:10:00Z" },
  ],
  ...over,
});

const input = (programmes: ReportProgrammeInput[]) => ({
  generatedAt: "2026-12-10T06:00:00Z",
  periodStart: "2026-12-09T06:00:00Z",
  periodEnd: "2026-12-10T06:00:00Z",
  programmes,
});

describe("buildReport", () => {
  it("groups current-cycle facts by status, in the standard field order", () => {
    const report = buildReport(input([programme()]));
    const facts = report.universities[0].programmes[0].facts;
    expect(Object.keys(facts)).toEqual(["CONFIRMED", "ESTIMATED", "UNANNOUNCED", "UNVERIFIED"]);
    expect(facts.CONFIRMED!.map((f) => f.fieldKey)).toEqual(["application_deadline_non_eu", "english_requirement"]);
    expect(facts.CONFIRMED![0].label).toBe("Deadline (non-EU applicants)");
  });

  it("lists only future confirmed or estimated dates as upcoming, soonest first", () => {
    const report = buildReport(input([programme()]));
    // The estimated 1 November 2026 opening is past; results are unannounced.
    expect(report.upcoming.map((u) => [u.fieldKey, u.date, u.daysLeft])).toEqual([["application_deadline_non_eu", "2027-01-15", 36]]);
  });

  it("shows previous-cycle dates only, and only verified ones, labelled with their year", () => {
    const section = buildReport(input([programme()])).universities[0].programmes[0];
    expect(section.previousCycle).toEqual({
      academicYear: "2026/27",
      dates: [expect.objectContaining({ fieldKey: "application_deadline_non_eu", value: "15 January 2026" })],
    });
  });

  it("states explicitly when no verified change was found", () => {
    const unverifiedOnly = programme({
      changes: [
        { fieldKey: "gpa_requirement", academicYear: "2027/28", previousValue: null, newValue: "Grade 2.5", previousStatus: null, newStatus: "UNVERIFIED", detectedAt: "2026-12-10T05:20:00Z", sourceUrl: null },
      ],
    });
    const report = buildReport(input([unverifiedOnly]));
    const section = report.universities[0].programmes[0];
    expect(section.noVerifiedChanges).toBe(true);
    expect(report.totals).toMatchObject({ changes: 1, verifiedChanges: 0 });
  });

  it("orders changes newest first and marks verified ones", () => {
    const report = buildReport(
      input([
        programme({
          changes: [
            { fieldKey: "english_requirement", academicYear: "2027/28", previousValue: "IELTS 6.0", newValue: "IELTS 6.5", previousStatus: "CONFIRMED", newStatus: "CONFIRMED", detectedAt: "2026-12-09T07:00:00Z", sourceUrl: null },
            { fieldKey: "application_deadline_non_eu", academicYear: "2027/28", previousValue: "31 January 2027", newValue: "15 January 2027", previousStatus: "CONFIRMED", newStatus: "CONFIRMED", detectedAt: "2026-12-10T05:20:00Z", sourceUrl: null },
          ],
        }),
      ]),
    );
    const section = report.universities[0].programmes[0];
    expect(section.changes.map((c) => c.fieldKey)).toEqual(["application_deadline_non_eu", "english_requirement"]);
    expect(section.noVerifiedChanges).toBe(false);
    expect(report.totals.verifiedChanges).toBe(2);
  });

  it("names failed checks with their error and last good check", () => {
    const failing = programme({
      sources: [
        { url: "https://uni.example/admissions", label: "Admissions", lastCheckStatus: "FAILED", lastError: "HTTP 403 Forbidden", lastSuccessfulCheckAt: "2026-12-01T05:00:00Z" },
      ],
    });
    const report = buildReport(input([failing]));
    expect(report.universities[0].programmes[0].failedChecks).toEqual([
      { url: "https://uni.example/admissions", label: "Admissions", error: "HTTP 403 Forbidden", lastSuccessfulCheckAt: "2026-12-01T05:00:00Z" },
    ]);
    expect(report.totals.failedChecks).toBe(1);
  });

  it("groups programmes by university, countries and universities alphabetically", () => {
    const report = buildReport(
      input([
        programme({ id: "p3", name: "Data Science", universityName: "Sapienza University of Rome", countryName: "Italy" }),
        programme({ id: "p2", name: "Computer Science" }),
        programme(),
      ]),
    );
    expect(report.universities.map((u) => [u.name, u.programmes.map((p) => p.name)])).toEqual([
      ["University of Bonn", ["Artificial Intelligence", "Computer Science"]],
      ["Sapienza University of Rome", ["Data Science"]],
    ]);
  });

  it("copes with a programme that has no current cycle", () => {
    const report = buildReport(input([programme({ currentCycle: null, previousCycle: null })]));
    expect(report.universities[0].programmes[0]).toMatchObject({ cycle: null, facts: {}, previousCycle: null, lastVerifiedAt: null });
  });
});

describe("daysUntil", () => {
  it("counts whole UTC days, ignoring the time of day", () => {
    expect(daysUntil("2027-01-15", "2027-01-14T23:59:00Z")).toBe(1);
    expect(daysUntil("2027-01-15", "2027-01-15T00:01:00Z")).toBe(0);
    expect(daysUntil("2027-03-01", "2027-02-01T12:00:00Z")).toBe(28);
    expect(daysUntil("2027-01-14", "2027-01-15T08:00:00Z")).toBe(-1);
  });
});
