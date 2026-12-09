import { describe, expect, it } from "vitest";
import type { ChatJson } from "../ai/deepseek";
import { buildExtractionPrompt, extractFacts, parseExtraction, placeRecurringDate, type ExtractionContext } from "./extract";

const ctx: ExtractionContext = {
  programmeName: "Artificial Intelligence",
  universityName: "University of Bonn",
  countryIso: "DE",
  countryName: "Germany",
  degreeLabel: "MSc",
  currentCycle: { academicYear: "2027/28", intakeLabel: "Winter Semester 2027/28" },
  previousCycle: { academicYear: "2026/27", intakeLabel: "Winter Semester 2026/27" },
  pageUrl: "https://www.informatik.uni-bonn.de/x",
  pageTitle: "Application",
  pageText: "Applications close on 15 January 2027.",
  candidateLinks: [
    { url: "https://www.informatik.uni-bonn.de/deadlines", text: "Deadlines" },
    { url: "https://www.informatik.uni-bonn.de/fees", text: "Fees" },
  ],
};

const answer = (body: object) => JSON.stringify(body);

describe("buildExtractionPrompt", () => {
  it("lists only the keys for the country and both cycles", () => {
    const { system, user } = buildExtractionPrompt(ctx);
    expect(system).toContain("uni_assist_vpd");
    expect(system).not.toContain("universitaly_preenrolment_deadline");
    expect(system).toContain('"2027/28" (Winter Semester 2027/28, starting in autumn 2027) and "2026/27"');
    expect(user).toContain("1. Deadlines — https://www.informatik.uni-bonn.de/deadlines");
    expect(user).toContain("Applications close on 15 January 2027.");
  });

  it("cuts very long pages and says so", () => {
    const { user, truncated } = buildExtractionPrompt({ ...ctx, pageText: "x".repeat(200_000) });
    expect(truncated).toBe(true);
    expect(user).toContain("(cut off at the end)");
  });
});

describe("summer intakes", () => {
  it("describes a summer-semester cycle as a spring start and skips autumn intakes", () => {
    const { system } = buildExtractionPrompt({
      ...ctx,
      currentCycle: { academicYear: "2027/28", intakeLabel: "Summer Semester 2028" },
      previousCycle: { academicYear: "2026/27", intakeLabel: "Summer Semester 2027" },
    });
    expect(system).toContain(`"2027/28" (Summer Semester 2028, starting in spring 2028)`);
    expect(system).toContain("e.g. a winter semester or an autumn/October start");
    expect(system).toContain('"15 October – 15 November" is 15 October – 15 November 2027');
  });
});

describe("parseExtraction", () => {
  it("keeps valid facts, drops unknown keys, other years and duplicates, and resolves links", () => {
    const result = parseExtraction(
      answer({
        page_relevant: true,
        facts: [
          { field_key: "application_deadline_non_eu", academic_year: "2027/28", value: "15 January 2027", date: "2027-01-15", quote: "Applications close on 15 January 2027." },
          { field_key: "application_deadline_non_eu", academic_year: "2027/28", value: "dup", quote: "x" },
          { field_key: "universitaly_preenrolment_deadline", academic_year: "2027/28", value: "IT only", quote: "x" },
          { field_key: "made_up_key", academic_year: "2027/28", value: "x", quote: "x" },
          { field_key: "tuition_fee", academic_year: "2025/26", value: "old", quote: "x" },
        ],
        links: [{ index: 2, reason: "fees" }, { index: 9, reason: "out of range" }],
      }),
      ctx,
    );
    expect(result.facts.map((f) => f.value)).toEqual(["15 January 2027"]);
    expect(result.facts[0].year_stated).toBe(true);
    expect(result.links).toEqual([{ url: "https://www.informatik.uni-bonn.de/fees", reason: "fees" }]);
  });

  it("files rules without a stated year under the newest cycle, where a dated fact wins", () => {
    const result = parseExtraction(
      answer({
        page_relevant: true,
        facts: [
          { field_key: "english_requirement", academic_year: "2026/27", value: "IELTS 7.0", quote: "IELTS 7.0", year_stated: false, relation: "adds_detail" },
          { field_key: "application_deadline_non_eu", academic_year: "2026/27", value: "every 15 Jan", quote: "x", year_stated: false },
          { field_key: "application_deadline_non_eu", academic_year: "2027/28", value: "15 January 2027", quote: "y", year_stated: true },
          { field_key: "tuition_fee", academic_year: "2026/27", value: "€0", quote: "z", year_stated: true, relation: "nonsense" },
        ],
      }),
      ctx,
    );
    expect(result.facts.map((f) => [f.field_key, f.academic_year, f.value])).toEqual([
      ["application_deadline_non_eu", "2027/28", "15 January 2027"],
      ["tuition_fee", "2026/27", "€0"],
      ["english_requirement", "2027/28", "IELTS 7.0"],
    ]);
    expect(result.facts.map((f) => f.relation)).toEqual(["none", "none", "adds_detail"]);
  });

  it("throws on malformed answers", () => {
    expect(() => parseExtraction("not json", ctx)).toThrow();
    expect(() => parseExtraction(answer({ facts: [] }), ctx)).toThrow();
  });
});

describe("extractFacts", () => {
  it("retries once when the first answer is invalid and adds up token usage", async () => {
    const replies = ["{oops", answer({ page_relevant: false, facts: [], links: [] })];
    const chat: ChatJson = async () => ({
      content: replies.shift()!,
      usage: { promptTokens: 100, completionTokens: 10, cacheHitTokens: 0 },
    });
    const result = await extractFacts(ctx, chat);
    expect(result.pageRelevant).toBe(false);
    expect(result.usage.promptTokens).toBe(200);
  });

  it("gives up after two invalid answers", async () => {
    const chat: ChatJson = async () => ({ content: "{oops", usage: { promptTokens: 1, completionTokens: 1, cacheHitTokens: 0 } });
    await expect(extractFacts(ctx, chat)).rejects.toThrow("could not be read");
  });
});

describe("placeRecurringDate", () => {
  const summer = { academicYear: "2027/28", intakeLabel: "Summer Semester 2028" };
  const winter = { academicYear: "2027/28", intakeLabel: "Winter Semester 2027/28" };

  it("moves a yearless summer-semester window to the autumn before the spring start", () => {
    const fact = { date: "2026-11-15", quote: "SS: 15 Oct - 15 Nov", value: "15 October 2026 – 15 November 2026" };
    expect(placeRecurringDate(fact, summer)).toEqual({ date: "2027-11-15", quote: fact.quote, value: "15 October 2027 – 15 November 2027" });
  });

  it("leaves dates already in the 12 months before the start", () => {
    const fact = { date: "2027-01-15", quote: "every year until 15 January", value: "15 January 2027" };
    expect(placeRecurringDate(fact, winter)).toBe(fact);
    const july = { date: "2027-07-15", quote: "applications close on 15 July", value: "15 July 2027" };
    expect(placeRecurringDate(july, winter)).toBe(july);
  });

  it("moves a date that falls after the start back a year", () => {
    const fact = { date: "2027-11-15", quote: "until 15 November", value: "15 November 2027" };
    expect(placeRecurringDate(fact, winter)).toMatchObject({ date: "2026-11-15", value: "15 November 2026" });
  });

  it("never touches a date whose quote names a year", () => {
    const fact = { date: "2026-11-15", quote: "15 November 2026", value: "15 November 2026" };
    expect(placeRecurringDate(fact, summer)).toBe(fact);
  });
});
