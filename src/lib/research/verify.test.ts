import { describe, expect, it } from "vitest";
import { isOwnPage, pageNamesProgramme } from "./verify";

describe("pageNamesProgramme", () => {
  const page = "# Master's degree in Artificial Intelligence and Robotics\nThe two-year **Data-Science** programme is taught in English.";

  it("finds the full name, ignoring case, Markdown and line breaks", () => {
    expect(pageNamesProgramme("artificial intelligence and robotics", page)).toBe(true);
  });

  it("treats & as and, and dashes as spaces", () => {
    expect(pageNamesProgramme("Artificial Intelligence & Robotics", page)).toBe(true);
    expect(pageNamesProgramme("Data Science", page)).toBe(true);
  });

  it("needs the whole name as whole words", () => {
    expect(pageNamesProgramme("Artificial Intelligence and Robotics Engineering", page)).toBe(false);
    expect(pageNamesProgramme("Robot", page)).toBe(false);
  });

  it("does not accept a name too short to mean anything", () => {
    expect(pageNamesProgramme("AI", "AI")).toBe(false);
  });
});

describe("isOwnPage", () => {
  it("accepts the programme page type", () => {
    expect(isOwnPage({ url: "https://uni.example/admissions", source_type: "PROGRAMME_PAGE" }, null)).toBe(true);
  });

  it("accepts the URL the programme was listed with, ignoring www and a trailing slash", () => {
    expect(isOwnPage({ url: "https://www.uni.example/msc-ai/", source_type: "OTHER" }, "https://uni.example/msc-ai")).toBe(true);
  });

  it("rejects other pages of the university", () => {
    expect(isOwnPage({ url: "https://uni.example/admissions", source_type: "ADMISSIONS_PAGE" }, "https://uni.example/msc-ai")).toBe(false);
  });
});
