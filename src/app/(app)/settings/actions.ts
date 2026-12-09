"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type SettingsResult = { ok: true } | { ok: false; message: string };

/** Turns the daily email digest on or off (in-app notifications always stay on). */
export async function setEmailNotifications(enabled: boolean): Promise<SettingsResult> {
  if (!z.boolean().safeParse(enabled).success) return { ok: false, message: "Invalid setting." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { ok: false, message: "Please sign in again." };
  const { error } = await supabase.from("profiles").update({ email_notifications: enabled }).eq("id", userId);
  if (error) return { ok: false, message: "Could not save the setting." };
  refresh();
  return { ok: true };
}
