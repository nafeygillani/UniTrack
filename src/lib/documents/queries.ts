import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import type { DocumentDraft } from "./extract";

type Tables = Database["public"]["Tables"];

export type DocumentItem = Pick<
  Tables["user_documents"]["Row"],
  "id" | "kind" | "file_name" | "mime_type" | "size_bytes" | "extraction_status" | "extraction_error" | "uploaded_at"
>;

/** The signed-in user's documents, newest first (RLS: owner only). Call inside <Suspense>. */
export const listDocuments = cache(async (): Promise<DocumentItem[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_documents")
    .select("id, kind, file_name, mime_type, size_bytes, extraction_status, extraction_error, uploaded_at")
    .order("uploaded_at", { ascending: false });
  if (error) throw new Error(`Could not load documents: ${error.message}`);
  return data;
});

export type AcademicProfile = Tables["academic_profiles"]["Row"] & {
  courses: Tables["academic_courses"]["Row"][];
  englishTests: Tables["english_tests"]["Row"][];
};

/** The user's current confirmed academic profile, or null. */
export const getCurrentProfile = cache(async (): Promise<AcademicProfile | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academic_profiles")
    .select("*, academic_courses(*), english_tests(*)")
    .eq("is_current", true)
    .maybeSingle();
  if (error) throw new Error(`Could not load the profile: ${error.message}`);
  if (!data) return null;
  const { academic_courses, english_tests, ...profile } = data;
  return { ...profile, courses: [...academic_courses].sort((x, y) => x.position - y.position), englishTests: english_tests };
});

export type DocumentForReview = DocumentItem & { extracted: DocumentDraft | null };

/** One of the user's documents with its AI draft. */
export const getDocumentForReview = cache(async (id: string): Promise<DocumentForReview | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_documents")
    .select("id, kind, file_name, mime_type, size_bytes, extraction_status, extraction_error, uploaded_at, extracted")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the document: ${error.message}`);
  return data ? { ...data, extracted: data.extracted as unknown as DocumentDraft | null } : null;
});

export type ProfileVersion = Pick<Tables["academic_profiles"]["Row"], "id" | "version" | "is_current" | "created_at" | "cgpa" | "degree_name">;

/** All saved versions of the user's profile, newest first. */
export const listProfileVersions = cache(async (): Promise<ProfileVersion[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academic_profiles")
    .select("id, version, is_current, created_at, cgpa, degree_name")
    .order("version", { ascending: false });
  if (error) throw new Error(`Could not load profile versions: ${error.message}`);
  return data;
});
