import { describe, expect, it } from "vitest";
import { checkRule, englishNeed, evaluate, germanGrade, type EligibilityProfile, type RequirementInput } from "./checks";
import { compareToCefr } from "./english";
import { categoriesForSsd, isDegreeTypeOnly, namesSubject, parseRules, type Rule } from "./rules";

const base = { quote: "quoted", alternative: null } as const;

// A fictional 4-year BS Computer Science from Pakistan: 108 of 135 credit hours done.
const profile: EligibilityProfile = {
  degree_name: "BS Computer Science",
  university_country: "Pakistan",
  degree_duration_years: 4,
  cgpa: 3.2,
  grading_scale: 4,
  total_credit_hours: 135,
  completed_credit_hours: 108,
  ects_stated: null,
  courses: [
    { name: "Programming Fundamentals", credits: 4, category: "PROGRAMMING", category_confirmed: true },
    { name: "Data Structures", credits: 4, category: "COMPUTER_SCIENCE", category_confirmed: true },
    { name: "Calculus", credits: 3, category: "MATHEMATICS", category_confirmed: true },
    { name: "Linear Algebra", credits: 3, category: "MATHEMATICS", category_confirmed: false },
    { name: "Probability and Statistics", credits: 3, category: "STATISTICS", category_confirmed: true },
    { name: "Applied Physics", credits: 3, category: "PHYSICS", category_confirmed: true },
    { name: "Islamic Studies", credits: 2, category: "SOCIAL_SCIENCES_HUMANITIES", category_confirmed: true },
  ],
  englishTests: [],
};

const rule = <T extends Rule["type"]>(r: Omit<Extract<Rule, { type: T }>, "quote" | "alternative"> & { alternative?: string | null }) =>
  ({ ...base, ...r }) as Extract<Rule, { type: T }>;

describe("grade rules", () => {
  it("PoliMi: CGPA 3.2 does not meet the Pakistan minimum of 3.3/4", () => {
    const r = checkRule(rule<"min_cgpa">({ type: "min_cgpa", factKey: "gpa_requirement", min: 3.3, scale: 4, country: "Pakistan" }), profile);
    expect(r.status).toBe("DOES_NOT_MEET");
    expect(r.summary).toContain("3.2/4");
    expect(r.summary).toContain("3.3/4");
  });

  it("a country rule does not apply to other countries, and needs the country", () => {
    const r = rule<"min_cgpa">({ type: "min_cgpa", factKey: "gpa_requirement", min: 3.3, scale: 4, country: "Pakistan" });
    expect(checkRule(r, { ...profile, university_country: "India" }).status).toBe("MEETS");
    expect(checkRule(r, { ...profile, university_country: null }).status).toBe("NEEDS_YOUR_INFO");
    expect(checkRule(r, { ...profile, cgpa: 3.3 }).status).toBe("MEETS");
  });

  it("compares different scales as a share of the maximum, as an estimate", () => {
    const r = checkRule(rule<"min_cgpa">({ type: "min_cgpa", factKey: "gpa_requirement", min: 7, scale: 10, country: null }), profile);
    expect(r.status).toBe("LIKELY_MEETS");
  });

  it("Udine 3/4 of the maximum and Turin 7/10: 3.2/4 is 80%", () => {
    expect(checkRule(rule<"min_grade_fraction">({ type: "min_grade_fraction", factKey: "gpa_requirement", fraction: 0.75 }), profile).status).toBe("MEETS");
    expect(checkRule(rule<"min_grade_fraction">({ type: "min_grade_fraction", factKey: "gpa_requirement", fraction: 0.85 }), profile).status).toBe("DOES_NOT_MEET");
    expect(checkRule(rule<"min_grade_fraction">({ type: "min_grade_fraction", factKey: "gpa_requirement", fraction: 0.75 }), { ...profile, cgpa: null }).status).toBe("NEEDS_YOUR_INFO");
  });

  it("converts to the German scale with the modified Bavarian formula (minimum pass 2.0)", () => {
    expect(germanGrade(3.2, 4)).toBeCloseTo(2.2);
    expect(germanGrade(4, 4)).toBe(1);
    expect(germanGrade(2, 4)).toBe(4);
    expect(germanGrade(8, 10)).toBeNull();
    const wuerzburg = checkRule(rule<"german_grade">({ type: "german_grade", factKey: "gpa_requirement", max: 2.0 }), profile);
    expect(wuerzburg.status).toBe("LIKELY_DOES_NOT_MEET");
    expect(wuerzburg.detail).toContain("= 2.2");
    expect(checkRule(rule<"german_grade">({ type: "german_grade", factKey: "gpa_requirement", max: 2.7 }), profile).status).toBe("LIKELY_MEETS");
  });

  it("a failed rule with another way to qualify needs verification", () => {
    const passau = rule<"german_grade">({ type: "german_grade", factKey: "gpa_requirement", max: 2.0, alternative: "ranked among the best 70% of graduates" });
    const r = checkRule(passau, profile);
    expect(r.status).toBe("REQUIRES_VERIFICATION");
    expect(r.summary).toContain("best 70%");
  });
});

describe("credit rules", () => {
  // 4 years × 60 ECTS over 135 credit hours ≈ 1.78 ECTS per credit hour.
  it("estimates ECTS per subject from credit hours", () => {
    const maths = checkRule(rule<"subject_credits">({ type: "subject_credits", factKey: "background_requirement", minEcts: 10, subjects: ["MATHEMATICS"], label: "mathematics" }), profile);
    expect(maths.status).toBe("LIKELY_MEETS");
    expect(maths.summary).toContain("About 11 ECTS");
    expect(maths.detail).toContain("1 of these courses");
    const cs = checkRule(rule<"subject_credits">({ type: "subject_credits", factKey: "background_requirement", minEcts: 18, subjects: ["COMPUTER_SCIENCE", "PROGRAMMING"], label: "computer science" }), profile);
    expect(cs.status).toBe("LIKELY_DOES_NOT_MEET");
  });

  it("needs duration and required credit hours to estimate", () => {
    const r = rule<"subject_credits">({ type: "subject_credits", factKey: "background_requirement", minEcts: 10, subjects: ["MATHEMATICS"], label: "mathematics" });
    expect(checkRule(r, { ...profile, total_credit_hours: null }).status).toBe("NEEDS_YOUR_INFO");
  });

  it("total ECTS uses a stated total first, else the 60-per-year estimate", () => {
    const r = rule<"total_ects">({ type: "total_ects", factKey: "background_requirement", minEcts: 210 });
    expect(checkRule(r, profile).status).toBe("LIKELY_MEETS");
    expect(checkRule(r, { ...profile, degree_duration_years: 3, total_credit_hours: 100 }).status).toBe("LIKELY_DOES_NOT_MEET");
    expect(checkRule(r, { ...profile, ects_stated: 240 }).status).toBe("MEETS");
  });

  it("degree length, continuous only as likely", () => {
    expect(checkRule(rule<"degree_length">({ type: "degree_length", factKey: "gpa_requirement", minYears: 3, continuous: false }), profile).status).toBe("MEETS");
    expect(checkRule(rule<"degree_length">({ type: "degree_length", factKey: "gpa_requirement", minYears: 4, continuous: true }), profile).status).toBe("LIKELY_MEETS");
    expect(checkRule(rule<"degree_length">({ type: "degree_length", factKey: "gpa_requirement", minYears: 4, continuous: false }), { ...profile, degree_duration_years: 3 }).status).toBe("DOES_NOT_MEET");
  });

  it("degree field: named, by main subject, or for the university to judge", () => {
    expect(checkRule(rule<"degree_field">({ type: "degree_field", factKey: "background_requirement", fields: ["Computer Science", "Mathematics"], subjects: [] }), profile).status).toBe("MEETS");
    expect(checkRule(rule<"degree_field">({ type: "degree_field", factKey: "background_requirement", fields: ["Information Engineering"], subjects: ["PROGRAMMING"] }), profile).status).toBe("LIKELY_MEETS");
    expect(checkRule(rule<"degree_field">({ type: "degree_field", factKey: "background_requirement", fields: ["Physics"], subjects: ["PHYSICS"] }), profile).status).toBe("REQUIRES_VERIFICATION");
    // "IT" must not match inside another word.
    expect(checkRule(rule<"degree_field">({ type: "degree_field", factKey: "background_requirement", fields: ["IT"], subjects: [] }), { ...profile, degree_name: "BS Digital Arts" }).status).toBe("REQUIRES_VERIFICATION");
  });
});

describe("English", () => {
  const b2 = rule<"english">({ type: "english", factKey: "english_requirement", cefr: "B2", tests: {}, moiAccepted: null, maxAgeYears: null });

  it("without a result, says what is needed", () => {
    const r = checkRule(b2, profile);
    expect(r.status).toBe("NEEDS_YOUR_INFO");
    expect(r.summary).toContain("IELTS 5.5");
    expect(r.summary).toContain("TOEFL iBT 4 (1–6 scale)");
    expect(r.summary).toContain("PTE 59");
  });

  it("checks a CEFR level with the test owners' tables, IELTS 6.5 borderline for C1", () => {
    expect(compareToCefr("IELTS", 6, "B2")).toBe("meets");
    expect(compareToCefr("IELTS", 6.5, "C1")).toBe("borderline");
    expect(compareToCefr("TOEFL_IBT", 4.5, "B2")).toBe("meets");
    expect(compareToCefr("TOEFL_IBT", 90, "B2")).toBeNull();
    const withIelts = { ...profile, englishTests: [{ test_type: "IELTS" as const, overall: 6.5, test_date: "2026-11-01" }] };
    expect(checkRule(b2, withIelts).status).toBe("MEETS");
  });

  it("uses the programme's own scores and refuses to compare TOEFL across scales", () => {
    const r = rule<"english">({ type: "english", factKey: "english_requirement", cefr: "B2", tests: { IELTS: 6.5, TOEFL_IBT: 80 }, moiAccepted: false, maxAgeYears: 2 });
    expect(englishNeed(r)).toBe("Needs IELTS 6.5, TOEFL iBT 80 (B2).");
    expect(checkRule(r, { ...profile, englishTests: [{ test_type: "IELTS", overall: 6, test_date: "2026-11-01" }] }, new Date("2027-01-10")).status).toBe("DOES_NOT_MEET");
    expect(checkRule(r, { ...profile, englishTests: [{ test_type: "TOEFL_IBT", overall: 4.5, test_date: "2026-11-01" }] }, new Date("2027-01-10")).status).toBe("REQUIRES_VERIFICATION");
    // Too old for "no more than two years".
    expect(checkRule(r, { ...profile, englishTests: [{ test_type: "IELTS", overall: 7, test_date: "2023-01-01" }] }, new Date("2027-01-10")).status).toBe("NEEDS_YOUR_INFO");
  });

  it("MOI letters count only where accepted", () => {
    const moi = { ...profile, englishTests: [{ test_type: "MOI" as const, overall: null, test_date: null }] };
    expect(checkRule({ ...b2, moiAccepted: true }, moi).status).toBe("MEETS");
    expect(checkRule({ ...b2, moiAccepted: false }, moi).status).toBe("NEEDS_YOUR_INFO");
    expect(checkRule(b2, moi).status).toBe("REQUIRES_VERIFICATION");
  });
});

describe("evaluate", () => {
  const requirements: RequirementInput[] = [
    { factKey: "gpa_requirement", factStatus: "UNVERIFIED", text: "Pakistan: minimum CGPA 3.3/4.0; 4-year continuous bachelor's only" },
    { factKey: "other_tests", factStatus: "CONFIRMED", text: "Online interview" },
  ];
  const rules: Rule[] = [
    rule<"min_cgpa">({ type: "min_cgpa", factKey: "gpa_requirement", min: 3.3, scale: 4, country: "Pakistan" }),
    rule<"degree_length">({ type: "degree_length", factKey: "gpa_requirement", minYears: 4, continuous: true }),
    rule<"assessment">({ type: "assessment", factKey: "other_tests", kind: "interview", description: "Online interview" }),
  ];

  it("takes the worst status, and flags requirements that were never found", () => {
    const { overall, results } = evaluate(profile, requirements, rules);
    expect(overall).toBe("DOES_NOT_MEET");
    expect(results.filter((r) => r.status === "INFORMATION_UNAVAILABLE").map((r) => r.factKey)).toEqual(["background_requirement", "english_requirement"]);
    expect(results.find((r) => r.factKey === "other_tests")?.status).toBe("PROCESS_STEP");
  });

  it("without a profile, asks for one", () => {
    expect(evaluate(null, requirements, rules).overall).toBe("NEEDS_YOUR_INFO");
  });
});

describe("rule parsing", () => {
  const texts = [
    { factKey: "gpa_requirement" as const, text: "Pakistan: minimum CGPA 3.3/4.0; 4-year continuous bachelor's only" },
    { factKey: "background_requirement" as const, text: "at least 30 CFU total in INF/01, ING-INF/05, MAT/01–MAT/09, SECS-S/01–SECS-S/06, FIS/01–FIS/08." },
    { factKey: "english_requirement" as const, text: "A certificate demonstrating a good command of the English language is required" },
  ];

  it("keeps rules with real quotes and turns the rest into 'other'", () => {
    const rules = parseRules(
      JSON.stringify({
        rules: [
          { fact_key: "gpa_requirement", type: "min_cgpa", quote: "minimum CGPA 3.3/4.0", min: 3.3, scale: 4, country: "Pakistan" },
          { fact_key: "gpa_requirement", type: "degree_length", quote: "4-year continuous bachelor's only", min_years: 4, continuous: true },
          { fact_key: "background_requirement", type: "subject_credits", quote: "at least 30 CFU total in INF/01", min_ects: 30, ssd_codes: ["INF/01", "ING-INF/05", "MAT/01–MAT/09", "SECS-S/01–SECS-S/06", "FIS/01–FIS/08"], label: "CS, maths, statistics, physics" },
          // Invented quote: dropped, and the requirement falls back to text.
          { fact_key: "english_requirement", type: "english", quote: "IELTS 6.5 required", tests: { IELTS: 6.5 } },
          { fact_key: "made_up", type: "other", quote: "x" },
        ],
      }),
      texts,
    );
    expect(rules.map((r) => [r.factKey, r.type])).toEqual([
      ["gpa_requirement", "min_cgpa"],
      ["gpa_requirement", "degree_length"],
      ["background_requirement", "subject_credits"],
      ["english_requirement", "other"],
    ]);
    const credits = rules[2] as Extract<Rule, { type: "subject_credits" }>;
    expect(credits.subjects.sort()).toEqual(["COMPUTER_SCIENCE", "DATA_SCIENCE_AI", "MATHEMATICS", "PHYSICS", "PROGRAMMING", "STATISTICS"]);
  });

  it("maps Italian sector codes, with MAT/06 as statistics", () => {
    expect(categoriesForSsd(["MAT/06"])).toEqual(["STATISTICS"]);
    expect(categoriesForSsd(["MAT/03"])).toEqual(["MATHEMATICS"]);
    expect(categoriesForSsd(["MAT/01-MAT/09"]).sort()).toEqual(["MATHEMATICS", "STATISTICS"]);
    expect(categoriesForSsd(["ING-INF/03"])).toEqual(["ELECTRICAL_ENGINEERING"]);
    expect(categoriesForSsd(["ING-INF/05"])).toContain("PROGRAMMING");
    expect(categoriesForSsd(["XYZ/01"])).toEqual([]);
  });
});

describe("rule parsing with wrong fact keys", () => {
  it("assigns a rule to the requirement whose text contains its quote", () => {
    const texts = [
      { factKey: "background_requirement" as const, text: "otherwise at least 42 CFU/ECTS in INF/01, ING-INF/05, MAT/01–MAT/09, FIS/01–FIS/03, of which 18 in INF/01 and ING-INF/05" },
      { factKey: "english_requirement" as const, text: "English at least B2 CEFR, proven by recognised certificate" },
    ];
    const rules = parseRules(
      JSON.stringify({
        rules: [
          { fact_key: "subject_credits_computer", type: "subject_credits", quote: "of which 18 in INF/01 and ING-INF/05", min_ects: 18, subjects: ["OTHER_ENGINEERING"], ssd_codes: ["INF/01", "ING-INF/05"], label: "CS" },
          { fact_key: "english_cefr", type: "english", quote: "English at least B2 CEFR", cefr: "B2" },
        ],
      }),
      texts,
    );
    expect(rules.map((r) => [r.factKey, r.type])).toEqual([
      ["background_requirement", "subject_credits"],
      ["english_requirement", "english"],
    ]);
    // Sector codes win over the model's own (wrong) category.
    expect((rules[0] as Extract<Rule, { type: "subject_credits" }>).subjects).not.toContain("OTHER_ENGINEERING");
  });
});

describe("credits earned before graduating", () => {
  it("uses completed credit hours, not the whole degree", () => {
    const r = rule<"earned_ects">({ type: "earned_ects", factKey: "gpa_requirement", minEcts: 165 });
    // 108 credit hours × 240/135 ≈ 192 ECTS.
    const ok = checkRule(r, profile);
    expect(ok.status).toBe("LIKELY_MEETS");
    expect(ok.summary).toContain("About 192 ECTS");
    expect(checkRule(r, { ...profile, completed_credit_hours: 80 }).status).toBe("LIKELY_DOES_NOT_MEET");
    expect(checkRule(r, { ...profile, completed_credit_hours: null }).status).toBe("NEEDS_YOUR_INFO");
  });
});

describe("estimates near the line", () => {
  it("calls ECTS within 5% too close to call", () => {
    // Maths 6 credit hours ≈ 10.7 ECTS.
    const near = checkRule(rule<"subject_credits">({ type: "subject_credits", factKey: "background_requirement", minEcts: 11, subjects: ["MATHEMATICS"], label: "mathematics" }), profile);
    expect(near.status).toBe("REQUIRES_VERIFICATION");
    expect(near.summary).toMatch(/^Too close to call/);
  });

  it("keeps only alternatives that appear in the text", () => {
    const texts = [{ factKey: "gpa_requirement" as const, text: "Final grade of 2.7 or better, or ranked among the best 70% of graduates" }];
    const [kept] = parseRules(JSON.stringify({ rules: [{ fact_key: "gpa_requirement", type: "german_grade", quote: "Final grade of 2.7 or better", max: 2.7, alternative: "ranked among the best 70% of graduates" }] }), texts);
    expect(kept.alternative).toBe("ranked among the best 70% of graduates");
    const [vague] = parseRules(JSON.stringify({ rules: [{ fact_key: "gpa_requirement", type: "german_grade", quote: "Final grade of 2.7 or better", max: 2.7, alternative: "subject_credits" }] }), texts);
    expect(vague.alternative).toBe("another option listed in the requirement");
  });
});

describe("rule parsing repairs", () => {
  it("takes a missing German grade from the quote", () => {
    const texts = [{ factKey: "gpa_requirement" as const, text: "Ranked among the best 70% of graduates within your cohort, or final grade of (equivalent to) 2.7 or better on the German grading scale" }];
    const [r] = parseRules(
      JSON.stringify({ rules: [{ fact_key: "gpa_requirement", type: "german_grade", quote: "final grade of (equivalent to) 2.7 or better on the German grading scale", alternative: "Ranked among the best 70% of graduates within your cohort" }] }),
      texts,
    );
    expect(r).toMatchObject({ type: "german_grade", max: 2.7, alternative: "Ranked among the best 70% of graduates within your cohort" });
  });

  it("merges the English rules of one requirement into one", () => {
    const texts = [{ factKey: "english_requirement" as const, text: "English B2 level knowledge required; B2 language certification valid only if obtained less than 5 years ago; an official MOI certification stating studies were fully conducted in English is accepted." }];
    const rules = parseRules(
      JSON.stringify({
        rules: [
          { fact_key: "english_requirement", type: "english", quote: "English B2 level knowledge required", cefr: "B2" },
          { fact_key: "english_requirement", type: "english", quote: "B2 language certification valid only if obtained less than 5 years ago", cefr: "B2", max_age_years: 5 },
          { fact_key: "english_requirement", type: "english", quote: "an official MOI certification stating studies were fully conducted in English is accepted", moi_accepted: true },
        ],
      }),
      texts,
    );
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ type: "english", cefr: "B2", moiAccepted: true });
  });
});

describe("subject credits are not degree totals", () => {
  it("tells subject credits from the degree total", () => {
    expect(namesSubject("at least 120 ECTS in computer science/mathematics")).toBe(true);
    expect(namesSubject("42 CFU in Computer Science")).toBe(true);
    expect(namesSubject("applicants must have earned at least 165 ECTS credits in their first-cycle degree")).toBe(false);
    expect(namesSubject("a bachelor's degree of at least 180 ECTS")).toBe(false);
  });

  it("does not accept a subject requirement as total_ects", () => {
    const text = "at least 120 ECTS in computer science/mathematics";
    const [r] = parseRules(JSON.stringify({ rules: [{ fact_key: "background_requirement", type: "total_ects", quote: text, min_ects: 120 }] }), [
      { factKey: "background_requirement", text },
    ]);
    expect(r).toMatchObject({ type: "other", fallback: true });
  });

  it("mentions an accepted English-taught degree in what is needed", () => {
    const rule = { type: "english", factKey: "english_requirement", quote: "B2", alternative: null, cefr: "B2", tests: { IELTS: 6 }, moiAccepted: true, maxAgeYears: null } as const;
    expect(englishNeed(rule)).toBe("Needs IELTS 6 (B2). A degree taught in English (medium-of-instruction letter) is also accepted.");
  });
});

describe("subject areas that only partly count", () => {
  const maths = (minEcts: number) =>
    rule<"subject_credits">({ type: "subject_credits", factKey: "background_requirement", minEcts, subjects: ["MATHEMATICS"], label: "mathematics (incl. theoretical computer science)", alsoCounts: "theoretical computer science" });

  it("asks to check rather than failing when the partly counted area may make up the difference", () => {
    const r = checkRule(maths(500), profile);
    expect(r.status).toBe("REQUIRES_VERIFICATION");
    expect(r.summary).toContain("Your theoretical computer science courses may make up the difference.");
  });

  it("still meets on the counted subjects alone", () => {
    expect(checkRule(maths(1), profile).status).toBe("LIKELY_MEETS");
  });

  it("keeps the partly counted area out of the counted subjects", () => {
    const text = "at least 35 ECTS in mathematics (incl. theoretical computer science)";
    const [r] = parseRules(
      JSON.stringify({ rules: [{ fact_key: "background_requirement", type: "subject_credits", quote: text, min_ects: 35, subjects: ["MATHEMATICS"], label: "mathematics", also_counts: "theoretical computer science" }] }),
      [{ factKey: "background_requirement", text }],
    );
    expect(r).toMatchObject({ type: "subject_credits", subjects: ["MATHEMATICS"], alsoCounts: "theoretical computer science" });
  });
});

describe("degree types are not fields of study", () => {
  it("tells degree types from fields", () => {
    expect(isDegreeTypeOnly("three-year university diploma/degree or recognised foreign qualification")).toBe(true);
    expect(isDegreeTypeOnly("specific curricular requirements set in the Degree Teaching Regulation")).toBe(true);
    expect(isDegreeTypeOnly("Bachelor in Computer Science")).toBe(false);
    expect(isDegreeTypeOnly("L-31")).toBe(false);
    expect(isDegreeTypeOnly("computer science")).toBe(false);
    expect(isDegreeTypeOnly("Mathematics")).toBe(false);
  });
});
