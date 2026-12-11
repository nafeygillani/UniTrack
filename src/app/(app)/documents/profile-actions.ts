"use server";

import { refresh } from "next/cache";
import { requestEligibilityCheck } from "@/lib/eligibility/request";
import { createClient } from "@/lib/supabase/server";
import { ProfileFormSchema, toSavePayload } from "@/lib/documents/profile-form";
import type { Json } from "@/lib/supabase/database.types";

export type SaveProfileResult = { ok: true } | { ok: false; message: string; field?: string };

/** Saves the reviewed form as a new profile version (and marks its source drafts confirmed). */
export async function saveProfile(values: unknown): Promise<SaveProfileResult> {
  const parsed = ProfileFormSchema.safeParse(values);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue.path.join(".");
    return { ok: false, message: `${issue.message}${where ? ` (${where.replace(/\.(\d+)\./, (_, i) => ` row ${Number(i) + 1}: `)})` : ""}`, field: String(issue.path[0] ?? "") };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_academic_profile", { p: toSavePayload(parsed.data) as unknown as Json });
  if (error) {
    console.error("save_academic_profile failed", error.message);
    return { ok: false, message: "Could not save the profile. Please check the values and try again." };
  }
  const { data } = await supabase.auth.getClaims();
  // A new profile version changes every result.
  if (data?.claims?.sub) await requestEligibilityCheck(data.claims.sub);
  refresh();
  return { ok: true };
}
