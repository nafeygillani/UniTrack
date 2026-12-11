"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requestEligibilityCheck } from "@/lib/eligibility/request";
import { createClient } from "@/lib/supabase/server";

export type TrackingActionResult = { ok: true } | { ok: false; message: string };

const ProgrammeId = z.uuid();
const Status = z.enum(["TRACKING", "APPLIED", "ARCHIVED"]);

async function signedInUserId() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

/** Start tracking a programme. Idempotent: tracking twice is not an error. */
export async function trackProgramme(programmeId: string): Promise<TrackingActionResult> {
  const id = ProgrammeId.safeParse(programmeId);
  if (!id.success) return { ok: false, message: "Unknown programme." };
  const { supabase, userId } = await signedInUserId();
  if (!userId) return { ok: false, message: "Please sign in again." };

  const { error } = await supabase
    .from("user_programmes")
    .upsert({ user_id: userId, programme_id: id.data }, { onConflict: "user_id,programme_id", ignoreDuplicates: true });
  if (error) return { ok: false, message: "Could not add the programme. Please try again." };
  await requestEligibilityCheck(userId, id.data);
  refresh();
  return { ok: true };
}

export async function untrackProgramme(programmeId: string): Promise<TrackingActionResult> {
  const id = ProgrammeId.safeParse(programmeId);
  if (!id.success) return { ok: false, message: "Unknown programme." };
  const { supabase, userId } = await signedInUserId();
  if (!userId) return { ok: false, message: "Please sign in again." };

  const { error } = await supabase
    .from("user_programmes")
    .delete()
    .eq("user_id", userId)
    .eq("programme_id", id.data);
  if (error) return { ok: false, message: "Could not remove the programme. Please try again." };
  refresh();
  return { ok: true };
}

export async function setTrackingStatus(programmeId: string, status: string): Promise<TrackingActionResult> {
  const id = ProgrammeId.safeParse(programmeId);
  const next = Status.safeParse(status);
  if (!id.success || !next.success) return { ok: false, message: "Invalid status." };
  const { supabase, userId } = await signedInUserId();
  if (!userId) return { ok: false, message: "Please sign in again." };

  const { error } = await supabase
    .from("user_programmes")
    .update({ tracking_status: next.data })
    .eq("user_id", userId)
    .eq("programme_id", id.data);
  if (error) return { ok: false, message: "Could not update the status. Please try again." };
  refresh();
  return { ok: true };
}

/** Check (or re-check) eligibility for one programme, tracked or not. */
export async function requestEligibility(programmeId: string): Promise<TrackingActionResult> {
  const id = ProgrammeId.safeParse(programmeId);
  if (!id.success) return { ok: false, message: "Unknown programme." };
  const { userId } = await signedInUserId();
  if (!userId) return { ok: false, message: "Please sign in again." };
  const ok = await requestEligibilityCheck(userId, id.data);
  if (!ok) return { ok: false, message: "Could not start the check. Please try again later." };
  refresh();
  return { ok: true };
}
