"use server";

import { tasks } from "@trigger.dev/sdk";
import { refresh } from "next/cache";
import { z } from "zod";
import { ALLOWED_MIME_TYPES, DOCUMENT_KINDS, isExtracted, MAX_DOCUMENT_BYTES } from "@/lib/documents/kinds";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { extractDocument } from "@/trigger/documents";

export type DocumentActionResult = { ok: true; id?: string; url?: string } | { ok: false; message: string };

async function signedInUserId() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

const Registration = z.object({
  kind: z.enum(DOCUMENT_KINDS as [string, ...string[]]),
  fileName: z.string().trim().min(1).max(200),
  storagePath: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/),
  mimeType: z.enum(ALLOWED_MIME_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_DOCUMENT_BYTES),
});

/** Records a file the browser has just uploaded to the user's folder, and starts reading it if it is an academic or English document. */
export async function registerDocument(input: unknown): Promise<DocumentActionResult> {
  const parsed = Registration.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That file can't be added." };
  const doc = parsed.data;
  const { supabase, userId } = await signedInUserId();
  if (!userId) return { ok: false, message: "Please sign in again." };
  if (!doc.storagePath.startsWith(`${userId}/`)) return { ok: false, message: "That file can't be added." };

  const kind = doc.kind as (typeof DOCUMENT_KINDS)[number];
  const extract = isExtracted(kind);
  const { data, error } = await supabase
    .from("user_documents")
    .insert({ kind, file_name: doc.fileName, storage_path: doc.storagePath, mime_type: doc.mimeType, size_bytes: doc.sizeBytes, extraction_status: extract ? "QUEUED" : "NONE" })
    .select("id")
    .single();
  if (error || !data) {
    await supabase.storage.from("documents").remove([doc.storagePath]);
    return { ok: false, message: "Could not save the document. Please try again." };
  }

  if (extract) {
    try {
      await tasks.trigger<typeof extractDocument>("extract-document", { documentId: data.id }, { idempotencyKey: `extract-${data.id}` });
    } catch (triggerError) {
      console.error("could not start document extraction", triggerError);
      await createAdminClient()
        .from("user_documents")
        .update({ extraction_status: "FAILED", extraction_error: "The reading job could not be started. Delete and upload it again later." })
        .eq("id", data.id);
    }
  }
  refresh();
  return { ok: true, id: data.id };
}

/** A short-lived link to open one of the user's own documents. */
export async function documentLink(id: string): Promise<DocumentActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Unknown document." };
  const { supabase } = await signedInUserId();
  const { data } = await supabase.from("user_documents").select("storage_path, file_name").eq("id", id).maybeSingle();
  if (!data) return { ok: false, message: "Unknown document." };
  const { data: signed, error } = await supabase.storage.from("documents").createSignedUrl(data.storage_path, 60);
  if (error || !signed) return { ok: false, message: "Could not open the document." };
  return { ok: true, url: signed.signedUrl };
}

export async function deleteDocument(id: string): Promise<DocumentActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Unknown document." };
  const { supabase } = await signedInUserId();
  const { data } = await supabase.from("user_documents").select("storage_path").eq("id", id).maybeSingle();
  if (!data) return { ok: false, message: "Unknown document." };
  const removed = await supabase.storage.from("documents").remove([data.storage_path]);
  if (removed.error) return { ok: false, message: "Could not delete the file." };
  const { error } = await supabase.from("user_documents").delete().eq("id", id);
  if (error) return { ok: false, message: "Could not delete the document." };
  refresh();
  return { ok: true };
}

/** Discards an extracted draft without changing the profile. */
export async function dismissDraft(id: string): Promise<DocumentActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Unknown document." };
  const { supabase } = await signedInUserId();
  const { data, error } = await supabase
    .from("user_documents")
    .update({ extraction_status: "DISMISSED", reviewed_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Could not dismiss it." };
  refresh();
  return { ok: true };
}

/** Reads an academic or English document again (e.g. after the reader improved), replacing its draft. */
export async function rereadDocument(id: string): Promise<DocumentActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Unknown document." };
  const { supabase } = await signedInUserId();
  // Through the user's session: proves the document is theirs.
  const { data } = await supabase.from("user_documents").select("id, kind, extraction_status").eq("id", id).maybeSingle();
  if (!data || !isExtracted(data.kind)) return { ok: false, message: "This document isn't read by AI." };
  if (!["READY", "FAILED", "DISMISSED", "CONFIRMED"].includes(data.extraction_status)) return { ok: false, message: "It is already being read." };

  const admin = createAdminClient();
  await admin.from("user_documents").update({ extraction_status: "QUEUED", extracted: null, extraction_error: null, reviewed_at: null }).eq("id", id);
  try {
    await tasks.trigger<typeof extractDocument>("extract-document", { documentId: id }, { idempotencyKey: `extract-${id}-${Date.now()}` });
  } catch (triggerError) {
    console.error("could not start document extraction", triggerError);
    await admin.from("user_documents").update({ extraction_status: "FAILED", extraction_error: "The reading job could not be started. Try again later." }).eq("id", id);
    return { ok: false, message: "Could not start reading it. Try again later." };
  }
  refresh();
  return { ok: true };
}
