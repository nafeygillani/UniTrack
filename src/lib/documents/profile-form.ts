/**
 * The editable profile form: built from the current profile, optionally
 * overlaid with a document's AI draft, and validated before it is saved as a
 * new profile version. Shared by the review and edit pages (client and server).
 */
import { z } from "zod";
import type { DocumentDraft, ProfileField } from "./extract";
import { COURSE_CATEGORIES, ENGLISH_TEST_TYPES, type CourseCategory, type EnglishTestType } from "./kinds";

export const TEXT_FIELDS = ["degree_name", "university_name", "university_country", "graduation_date", "ects_stated_source", "notes"] as const;
export const NUMBER_FIELDS = ["degree_duration_years", "cgpa", "grading_scale", "total_credit_hours", "completed_credit_hours", "ects_stated"] as const;

export type FormCourse = {
  key: string;
  code: string;
  name: string;
  term: string;
  /** Total ("4") or theory + lab ("3+1"). */
  credits: string;
  grade: string;
  gradePoints: string;
  category: CourseCategory;
  categoryConfirmed: boolean;
  /** From a draft: whether the course name was found in the document text. */
  found?: boolean;
};

export type FormEnglishTest = {
  key: string;
  testType: EnglishTestType;
  overall: string;
  listening: string;
  reading: string;
  writing: string;
  speaking: string;
  testDate: string;
  reference: string;
  sourceDocumentId: string | null;
  verified?: boolean;
};

export type ProfileFormValues = {
  degree_name: string;
  university_name: string;
  university_country: string;
  degree_duration_years: string;
  graduation_status: "" | "GRADUATED" | "EXPECTED";
  graduation_date: string;
  cgpa: string;
  grading_scale: string;
  total_credit_hours: string;
  completed_credit_hours: string;
  ects_stated: string;
  ects_stated_source: string;
  notes: string;
  courses: FormCourse[];
  englishTests: FormEnglishTest[];
  sourceDocumentIds: string[];
};

/** What the review screen shows next to a field filled from the document. */
export type FieldNote = { verified: boolean; quote: string | null; previous: string };
export type FormNotes = Partial<Record<ProfileField, FieldNote>>;

export type ProfileLike = {
  degree_name: string | null;
  university_name: string | null;
  university_country: string | null;
  degree_duration_years: number | null;
  graduation_status: string | null;
  graduation_date: string | null;
  cgpa: number | null;
  grading_scale: number | null;
  total_credit_hours: number | null;
  completed_credit_hours: number | null;
  ects_stated: number | null;
  ects_stated_source: string | null;
  notes: string | null;
  source_document_ids: string[];
  courses: { code: string | null; name: string; term: string | null; credits: number | null; theory_credits: number | null; lab_credits: number | null; grade: string | null; grade_points: number | null; category: CourseCategory; category_confirmed: boolean }[];
  englishTests: { test_type: EnglishTestType; overall: number | null; listening: number | null; reading: number | null; writing: number | null; speaking: number | null; test_date: string | null; reference: string | null; source_document_id: string | null }[];
};

const s = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
let keySeq = 0;
export const newKey = () => `k${++keySeq}-${Math.random().toString(36).slice(2, 8)}`;

/** "3+1" when the split is known, else the total. */
export function creditsText(total: number | null, theory: number | null, lab: number | null): string {
  return theory != null && lab != null ? `${theory}+${lab}` : s(total);
}

/** Parses "4", "3+1" or "3 + 1" into total, theory and lab credit hours. */
export function parseCredits(text: string): { credits: number | null; theory: number | null; lab: number | null } | null {
  const value = text.trim().replace(/,/g, ".");
  if (value === "") return { credits: null, theory: null, lab: null };
  const split = /^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)$/.exec(value);
  if (split) {
    const theory = Number(split[1]);
    const lab = Number(split[2]);
    return { credits: theory + lab, theory, lab };
  }
  return /^\d+(?:\.\d+)?$/.test(value) ? { credits: Number(value), theory: null, lab: null } : null;
}

export function emptyForm(): ProfileFormValues {
  return {
    degree_name: "", university_name: "", university_country: "", degree_duration_years: "", graduation_status: "", graduation_date: "",
    cgpa: "", grading_scale: "", total_credit_hours: "", completed_credit_hours: "", ects_stated: "", ects_stated_source: "", notes: "",
    courses: [], englishTests: [], sourceDocumentIds: [],
  };
}

export function profileToForm(profile: ProfileLike | null): ProfileFormValues {
  if (!profile) return emptyForm();
  return {
    degree_name: s(profile.degree_name),
    university_name: s(profile.university_name),
    university_country: s(profile.university_country),
    degree_duration_years: s(profile.degree_duration_years),
    graduation_status: profile.graduation_status === "GRADUATED" || profile.graduation_status === "EXPECTED" ? profile.graduation_status : "",
    graduation_date: s(profile.graduation_date),
    cgpa: s(profile.cgpa),
    grading_scale: s(profile.grading_scale),
    total_credit_hours: s(profile.total_credit_hours),
    completed_credit_hours: s(profile.completed_credit_hours),
    ects_stated: s(profile.ects_stated),
    ects_stated_source: s(profile.ects_stated_source),
    notes: s(profile.notes),
    courses: profile.courses.map((c) => ({
      key: newKey(), code: s(c.code), name: c.name, term: s(c.term), credits: creditsText(c.credits, c.theory_credits, c.lab_credits), grade: s(c.grade),
      gradePoints: s(c.grade_points), category: c.category, categoryConfirmed: c.category_confirmed,
    })),
    englishTests: profile.englishTests.map((t) => ({
      key: newKey(), testType: t.test_type, overall: s(t.overall), listening: s(t.listening), reading: s(t.reading), writing: s(t.writing),
      speaking: s(t.speaking), testDate: s(t.test_date), reference: s(t.reference), sourceDocumentId: t.source_document_id,
    })),
    sourceDocumentIds: [...profile.source_document_ids],
  };
}

/**
 * Overlays a document's draft on the form: profile fields found in the
 * document replace the current values (noted, with the previous value), a
 * transcript's course list replaces the current one, and English tests replace
 * existing tests of the same type.
 */
export function applyDraft(form: ProfileFormValues, draft: DocumentDraft, documentId: string): { values: ProfileFormValues; notes: FormNotes } {
  const values: ProfileFormValues = { ...form, courses: [...form.courses], englishTests: [...form.englishTests] };
  const notes: FormNotes = {};
  for (const [field, draftValue] of Object.entries(draft.profile) as [ProfileField, DocumentDraft["profile"][ProfileField]][]) {
    if (!draftValue) continue;
    const previous = values[field] as string;
    let next = String(draftValue.value);
    if (field === "graduation_date" && /^\d{4}-\d{2}$/.test(next)) next = `${next}-01`;
    (values as Record<string, unknown>)[field] = next;
    notes[field] = { verified: draftValue.verified, quote: draftValue.quote, previous: previous === next ? "" : previous };
  }
  if (draft.courses.length) {
    values.courses = draft.courses.map((c) => ({
      key: newKey(), code: c.code ?? "", name: c.name, term: c.term ?? "", credits: creditsText(c.credits, c.theoryCredits, c.labCredits), grade: c.grade ?? "",
      gradePoints: s(c.gradePoints), category: c.category, categoryConfirmed: false, found: c.found,
    }));
  }
  for (const t of draft.englishTests) {
    values.englishTests = values.englishTests.filter((existing) => existing.testType !== t.testType);
    values.englishTests.push({
      key: newKey(), testType: t.testType, overall: s(t.overall), listening: s(t.listening), reading: s(t.reading), writing: s(t.writing),
      speaking: s(t.speaking), testDate: t.testDate && /^\d{4}-\d{2}$/.test(t.testDate) ? `${t.testDate}-01` : t.testDate ?? "",
      reference: t.reference ?? "", sourceDocumentId: documentId, verified: t.verified,
    });
  }
  if (!values.sourceDocumentIds.includes(documentId)) values.sourceDocumentIds.push(documentId);
  return { values, notes };
}

// ---- Validation into the save_academic_profile payload ----

const optionalNumber = (max: number) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v.replace(",", "."))))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= max), { message: `Enter a number between 0 and ${max}` });
const optionalText = (max: number) => z.string().trim().max(max).transform((v) => (v === "" ? null : v));
const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), { message: "Use a full date" })
  .transform((v) => (v === "" ? null : v));

export const ProfileFormSchema = z
  .object({
    degree_name: optionalText(200),
    university_name: optionalText(200),
    university_country: optionalText(100),
    degree_duration_years: optionalNumber(8),
    graduation_status: z.enum(["", "GRADUATED", "EXPECTED"]).transform((v) => (v === "" ? null : v)),
    graduation_date: optionalDate,
    cgpa: optionalNumber(100),
    grading_scale: optionalNumber(100),
    total_credit_hours: optionalNumber(1000),
    completed_credit_hours: optionalNumber(1000),
    ects_stated: optionalNumber(1000),
    ects_stated_source: optionalText(300),
    notes: optionalText(2000),
    courses: z
      .array(
        z.object({
          code: optionalText(40),
          name: z.string().trim().min(1, "Course name is required").max(300),
          term: optionalText(60),
          credits: z
            .string()
            .transform((v, ctx) => {
              const parsed = parseCredits(v);
              if (!parsed || (parsed.credits ?? 0) > 60) {
                ctx.addIssue({ code: "custom", message: "Credits must be a number like 3, or theory+lab like 3+1" });
                return z.NEVER;
              }
              return parsed;
            }),
          grade: optionalText(20),
          gradePoints: optionalNumber(100),
          category: z.enum(COURSE_CATEGORIES as [CourseCategory, ...CourseCategory[]]),
          categoryConfirmed: z.boolean(),
        }),
      )
      .max(150),
    englishTests: z
      .array(
        z.object({
          testType: z.enum(ENGLISH_TEST_TYPES as [EnglishTestType, ...EnglishTestType[]]),
          overall: optionalNumber(200),
          listening: optionalNumber(200),
          reading: optionalNumber(200),
          writing: optionalNumber(200),
          speaking: optionalNumber(200),
          testDate: optionalDate,
          reference: optionalText(80),
          sourceDocumentId: z.uuid().nullable(),
        }),
      )
      .max(10),
    sourceDocumentIds: z.array(z.uuid()).max(50),
  })
  .refine((v) => v.cgpa === null || v.grading_scale === null || v.cgpa <= v.grading_scale, { message: "CGPA is above the grading scale", path: ["cgpa"] })
  .refine((v) => v.completed_credit_hours === null || v.total_credit_hours === null || v.completed_credit_hours <= v.total_credit_hours, {
    message: "Completed is more than the degree requires",
    path: ["completed_credit_hours"],
  })
  .refine((v) => v.ects_stated === null || v.ects_stated_source !== null, { message: "Say which document states the ECTS total", path: ["ects_stated_source"] });

export type ValidatedProfile = z.output<typeof ProfileFormSchema>;

/** Shape expected by public.save_academic_profile(p jsonb). */
export function toSavePayload(v: ValidatedProfile) {
  return {
    degree_name: v.degree_name,
    university_name: v.university_name,
    university_country: v.university_country,
    degree_duration_years: v.degree_duration_years,
    graduation_status: v.graduation_status,
    graduation_date: v.graduation_date,
    cgpa: v.cgpa,
    grading_scale: v.grading_scale,
    total_credit_hours: v.total_credit_hours,
    completed_credit_hours: v.completed_credit_hours,
    ects_stated: v.ects_stated,
    ects_stated_source: v.ects_stated_source,
    notes: v.notes,
    source_document_ids: v.sourceDocumentIds,
    courses: v.courses.map((c) => ({
      code: c.code, name: c.name, term: c.term, credits: c.credits.credits, theory_credits: c.credits.theory, lab_credits: c.credits.lab, grade: c.grade, grade_points: c.gradePoints,
      category: c.category, category_confirmed: c.categoryConfirmed,
    })),
    english_tests: v.englishTests.map((t) => ({
      test_type: t.testType, overall: t.overall, listening: t.listening, reading: t.reading, writing: t.writing,
      speaking: t.speaking, test_date: t.testDate, reference: t.reference, source_document_id: t.sourceDocumentId,
    })),
  };
}
