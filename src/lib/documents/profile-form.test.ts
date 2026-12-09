import { describe, expect, it } from "vitest";
import type { DocumentDraft } from "./extract";
import { applyDraft, emptyForm, ProfileFormSchema, profileToForm, toSavePayload, type ProfileLike } from "./profile-form";

const DOC = "11111111-1111-4111-8111-111111111111";

const current: ProfileLike = {
  degree_name: "BS CS", university_name: "PU", university_country: null, degree_duration_years: 4, graduation_status: "EXPECTED",
  graduation_date: null, cgpa: 3.1, grading_scale: 4, total_credit_hours: 130, completed_credit_hours: null, ects_stated: null, ects_stated_source: null, notes: null,
  source_document_ids: [],
  courses: [{ code: null, name: "Old course", term: null, credits: 3, theory_credits: null, lab_credits: null, grade: "B", grade_points: null, category: "OTHER", category_confirmed: true }],
  englishTests: [
    { test_type: "IELTS", overall: 6.5, listening: null, reading: null, writing: null, speaking: null, test_date: null, reference: null, source_document_id: null },
    { test_type: "MOI", overall: null, listening: null, reading: null, writing: null, speaking: null, test_date: null, reference: null, source_document_id: null },
  ],
};

const draft: DocumentDraft = {
  version: "d2", kind: "TRANSCRIPT", method: "PDF_TEXT", pageCount: 2, holderName: null, notes: [], truncated: false,
  profile: {
    cgpa: { value: 3.2, quote: "CGPA: 3.20", verified: true },
    total_credit_hours: { value: 136, quote: "Total: 136", verified: false },
    graduation_date: { value: "2025-06", quote: "June 2025", verified: true },
  },
  courses: [{ code: "MATH-101", name: "Calculus", term: null, credits: 4, theoryCredits: 3, labCredits: 1, grade: "A", gradePoints: 4, category: "MATHEMATICS", found: true }],
  englishTests: [{ testType: "IELTS", overall: 7, listening: 7.5, reading: null, writing: null, speaking: null, testDate: null, reference: null, quote: "7.0", verified: true }],
};

describe("applyDraft", () => {
  const { values, notes } = applyDraft(profileToForm(current), draft, DOC);

  it("overlays document values and remembers what they replace", () => {
    expect(values.cgpa).toBe("3.2");
    expect(notes.cgpa).toEqual({ verified: true, quote: "CGPA: 3.20", previous: "3.1" });
    expect(notes.total_credit_hours).toMatchObject({ verified: false, previous: "130" });
    expect(values.degree_name).toBe("BS CS");
  });

  it("turns a month into the first day of that month", () => {
    expect(values.graduation_date).toBe("2025-06-01");
  });

  it("replaces the course list with the transcript's, as unconfirmed categories", () => {
    expect(values.courses.map((c) => [c.name, c.category, c.categoryConfirmed])).toEqual([["Calculus", "MATHEMATICS", false]]);
  });

  it("replaces an English test of the same type and keeps others", () => {
    expect(values.englishTests.map((t) => [t.testType, t.overall, t.sourceDocumentId])).toEqual([
      ["MOI", "", null],
      ["IELTS", "7", DOC],
    ]);
    expect(values.sourceDocumentIds).toEqual([DOC]);
  });
});

describe("ProfileFormSchema", () => {
  it("converts the form into the save payload", () => {
    const { values } = applyDraft(profileToForm(current), draft, DOC);
    const parsed = ProfileFormSchema.parse(values);
    const payload = toSavePayload(parsed);
    expect(payload).toMatchObject({ cgpa: 3.2, grading_scale: 4, total_credit_hours: 136, graduation_date: "2025-06-01", university_country: null, source_document_ids: [DOC] });
    expect(payload.courses[0]).toEqual({ code: "MATH-101", name: "Calculus", term: null, credits: 4, theory_credits: 3, lab_credits: 1, grade: "A", grade_points: 4, category: "MATHEMATICS", category_confirmed: false });
  });

  it("rejects a CGPA above its scale, nameless courses and an unsourced ECTS total", () => {
    expect(ProfileFormSchema.safeParse({ ...emptyForm(), cgpa: "4.5", grading_scale: "4" }).success).toBe(false);
    const course = { key: "k", code: "", name: " ", term: "", credits: "", grade: "", gradePoints: "", category: "OTHER", categoryConfirmed: true };
    expect(ProfileFormSchema.safeParse({ ...emptyForm(), courses: [course] }).success).toBe(false);
    expect(ProfileFormSchema.safeParse({ ...emptyForm(), ects_stated: "240" }).success).toBe(false);
    expect(ProfileFormSchema.safeParse({ ...emptyForm(), ects_stated: "240", ects_stated_source: "Degree certificate" }).success).toBe(true);
  });

  it("accepts a decimal comma and rejects text in number fields", () => {
    expect(ProfileFormSchema.parse({ ...emptyForm(), cgpa: "3,2" }).cgpa).toBe(3.2);
    expect(ProfileFormSchema.safeParse({ ...emptyForm(), cgpa: "three" }).success).toBe(false);
  });
});

describe("parseCredits", () => {
  it("reads totals and theory+lab splits", async () => {
    const { parseCredits, creditsText } = await import("./profile-form");
    expect(parseCredits("3+1")).toEqual({ credits: 4, theory: 3, lab: 1 });
    expect(parseCredits(" 2 + 1 ")).toEqual({ credits: 3, theory: 2, lab: 1 });
    expect(parseCredits("0+0")).toEqual({ credits: 0, theory: 0, lab: 0 });
    expect(parseCredits("4")).toEqual({ credits: 4, theory: null, lab: null });
    expect(parseCredits("1,5")).toEqual({ credits: 1.5, theory: null, lab: null });
    expect(parseCredits("")).toEqual({ credits: null, theory: null, lab: null });
    expect(parseCredits("three")).toBeNull();
    expect(parseCredits("3+")).toBeNull();
    expect(creditsText(4, 3, 1)).toBe("3+1");
    expect(creditsText(4, null, null)).toBe("4");
  });

  it("keeps the split from a draft in the form", () => {
    const { values } = applyDraft(emptyForm(), draft, DOC);
    expect(values.courses[0].credits).toBe("3+1");
  });
});

describe("completed credit hours", () => {
  it("round-trips and must not exceed the required total", () => {
    const form = { ...emptyForm(), degree_name: "BS CS", total_credit_hours: "135", completed_credit_hours: "108" };
    const ok = ProfileFormSchema.safeParse(form);
    expect(ok.success && toSavePayload(ok.data).completed_credit_hours).toBe(108);
    const bad = ProfileFormSchema.safeParse({ ...form, completed_credit_hours: "140" });
    expect(bad.success).toBe(false);
  });
});
