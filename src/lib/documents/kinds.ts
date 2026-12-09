import type { Database } from "@/lib/supabase/database.types";

export type DocumentKind = Database["public"]["Enums"]["document_kind"];
export type ExtractionStatus = Database["public"]["Enums"]["extraction_status"];
export type CourseCategory = Database["public"]["Enums"]["course_category"];
export type EnglishTestType = Database["public"]["Enums"]["english_test_type"];

export const DOCUMENT_KINDS: DocumentKind[] = ["TRANSCRIPT", "DEGREE_CERTIFICATE", "ENGLISH_TEST", "MATRIC", "INTERMEDIATE", "CV", "RECOMMENDATION", "OTHER"];

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  TRANSCRIPT: "Transcript",
  DEGREE_CERTIFICATE: "Degree or provisional certificate",
  ENGLISH_TEST: "English test (IELTS, TOEFL, …)",
  MATRIC: "Matriculation certificate",
  INTERMEDIATE: "Intermediate certificate",
  CV: "CV",
  RECOMMENDATION: "Recommendation letter",
  OTHER: "Other",
};

/** Kinds the AI reads to draft the profile; the rest are stored only. */
export const EXTRACTED_KINDS: readonly DocumentKind[] = ["TRANSCRIPT", "DEGREE_CERTIFICATE", "ENGLISH_TEST"];
export const isExtracted = (kind: DocumentKind) => EXTRACTED_KINDS.includes(kind);

export const ALLOWED_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const EXTENSIONS: Record<AllowedMimeType, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export const EXTRACTION_STATUS_LABELS: Record<ExtractionStatus, string> = {
  NONE: "Stored",
  QUEUED: "Waiting to be read",
  RUNNING: "Reading…",
  READY: "Ready to review",
  CONFIRMED: "Added to profile",
  DISMISSED: "Dismissed",
  FAILED: "Could not be read",
};

export const COURSE_CATEGORIES: CourseCategory[] = [
  "MATHEMATICS", "STATISTICS", "COMPUTER_SCIENCE", "PROGRAMMING", "DATA_SCIENCE_AI",
  "ELECTRICAL_ENGINEERING", "OTHER_ENGINEERING", "PHYSICS", "NATURAL_SCIENCES",
  "ECONOMICS_BUSINESS", "SOCIAL_SCIENCES_HUMANITIES", "LANGUAGES_COMMUNICATION", "PROJECT_THESIS", "OTHER",
];

export const COURSE_CATEGORY_LABELS: Record<CourseCategory, string> = {
  MATHEMATICS: "Mathematics",
  STATISTICS: "Statistics & probability",
  COMPUTER_SCIENCE: "Computer science (theory & systems)",
  PROGRAMMING: "Programming & software engineering",
  DATA_SCIENCE_AI: "Data science, ML & AI",
  ELECTRICAL_ENGINEERING: "Electrical & electronic engineering",
  OTHER_ENGINEERING: "Other engineering",
  PHYSICS: "Physics",
  NATURAL_SCIENCES: "Other natural sciences",
  ECONOMICS_BUSINESS: "Economics & business",
  SOCIAL_SCIENCES_HUMANITIES: "Social sciences & humanities",
  LANGUAGES_COMMUNICATION: "Languages & communication",
  PROJECT_THESIS: "Project / thesis / internship",
  OTHER: "Other",
};

export const ENGLISH_TEST_TYPES: EnglishTestType[] = ["IELTS", "TOEFL_IBT", "PTE", "DUOLINGO", "CAMBRIDGE", "MOI", "OTHER"];
export const ENGLISH_TEST_LABELS: Record<EnglishTestType, string> = {
  IELTS: "IELTS Academic",
  TOEFL_IBT: "TOEFL iBT",
  PTE: "PTE Academic",
  DUOLINGO: "Duolingo English Test",
  CAMBRIDGE: "Cambridge (C1/C2)",
  MOI: "Medium of instruction letter",
  OTHER: "Other",
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
