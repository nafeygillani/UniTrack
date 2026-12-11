import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, signInMethod } from "./client-info";

/** How long sign-in activity is kept. */
export const SIGN_IN_RETENTION_DAYS = 90;

/**
 * Records a completed sign-in with the visitor's IP and browser, and deletes
 * entries past the retention period. Never throws: a failure here must not
 * block signing in.
 */
export async function recordSignIn(userId: string, headers: Headers, accessToken: string | null): Promise<void> {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("sign_in_events").insert({
      user_id: userId,
      ip: clientIp(headers),
      user_agent: headers.get("user-agent")?.slice(0, 500) ?? null,
      method: signInMethod(accessToken),
    });
    if (error) throw error;

    const cutoff = new Date(Date.now() - SIGN_IN_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { error: cleanupError } = await admin.from("sign_in_events").delete().lt("created_at", cutoff);
    if (cleanupError) throw cleanupError;
  } catch (error) {
    console.error("recordSignIn failed", { message: error instanceof Error ? error.message : String(error) });
  }
}
