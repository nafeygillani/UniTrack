import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatJson } from "../ai/deepseek";
import { createDeepseekOcr, type Ocr } from "../ai/deepseek-ocr";
import type { Database } from "../supabase/database.types";
import { extractDocumentDraft } from "./extract";
import { isExtracted, type DocumentKind } from "./kinds";
import { documentText, letterCount } from "./text";

export type ExtractionDeps = {
  db: SupabaseClient<Database>;
  chat: ChatJson;
  ocr?: Ocr;
  log?: (message: string) => void;
};

export type ExtractionOutcome = { status: "READY" | "FAILED" | "SKIPPED"; courses?: number; method?: string; error?: string };

/** Downloads a document, reads its text (text layer or OCR), drafts profile data and stores it for review. */
export async function runExtraction(deps: ExtractionDeps, documentId: string): Promise<ExtractionOutcome> {
  const { db, chat, log } = deps;
  const { data: doc, error } = await db
    .from("user_documents")
    .select("id, kind, file_name, storage_path, mime_type, extraction_status")
    .eq("id", documentId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the document: ${error.message}`);
  if (!doc || !isExtracted(doc.kind as DocumentKind) || !["QUEUED", "FAILED", "RUNNING"].includes(doc.extraction_status)) {
    return { status: "SKIPPED" };
  }

  await db.from("user_documents").update({ extraction_status: "RUNNING", extraction_error: null }).eq("id", doc.id);
  try {
    const file = await db.storage.from("documents").download(doc.storage_path);
    if (file.error || !file.data) throw new Error("The file could not be downloaded from storage.");
    const bytes = new Uint8Array(await file.data.arrayBuffer());

    const ocr = deps.ocr ?? createDeepseekOcr(requireKey());
    const text = await documentText(bytes, doc.file_name, doc.mime_type, ocr);
    log?.(`Document ${doc.id}: ${text.pageCount} page(s) read by ${text.method}`);
    if (letterCount(text.text) < 40) throw new Error("No readable text was found. Try a clearer scan or photo.");

    const draft = await extractDocumentDraft({ kind: doc.kind as DocumentKind, text: text.text, method: text.method, pageCount: text.pageCount }, chat);
    await db
      .from("user_documents")
      .update({ extraction_status: "READY", extracted: draft, extracted_at: new Date().toISOString(), extraction_error: null })
      .eq("id", doc.id);
    log?.(`Document ${doc.id}: draft with ${Object.keys(draft.profile).length} profile fields, ${draft.courses.length} courses, ${draft.englishTests.length} English tests`);
    return { status: "READY", courses: draft.courses.length, method: text.method };
  } catch (failure) {
    const message = failure instanceof Error ? failure.message : String(failure);
    await db.from("user_documents").update({ extraction_status: "FAILED", extraction_error: message.slice(0, 500) }).eq("id", doc.id);
    log?.(`Document ${doc.id}: extraction failed: ${message}`);
    return { status: "FAILED", error: message };
  }
}

function requireKey(): string {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new Error("DEEPSEEK_API_KEY is not set");
  return key;
}
