"use server";

import { refresh } from "next/cache";
import {
  previewProgrammeUrl,
  saveSubmittedProgramme,
  type ConfirmInput,
  type PreviewResult,
  type SaveResult,
} from "@/lib/catalogue/submit";

export type PreviewState = PreviewResult | { kind: "idle" };

/** Step 1: read the pasted page and propose an entry. Saves nothing. */
export async function previewProgramme(_previous: PreviewState, formData: FormData): Promise<PreviewState> {
  const url = formData.get("url");
  if (typeof url !== "string" || !url.trim()) return { kind: "error", message: "Paste the programme's web address." };
  try {
    return await previewProgrammeUrl(url);
  } catch (error) {
    console.error("preview programme failed", error);
    return { kind: "error", message: "Something went wrong while reading that page. Please try again." };
  }
}

/** Step 2: save the reviewed entry, track it, and start its first research run. */
export async function confirmProgramme(input: ConfirmInput): Promise<SaveResult> {
  try {
    const result = await saveSubmittedProgramme(input);
    if (result.ok) refresh();
    return result;
  } catch (error) {
    console.error("save programme failed", error);
    return { ok: false, message: "Could not save the programme. Please try again." };
  }
}
