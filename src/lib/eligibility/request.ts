import "server-only";
import { tasks } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import type { checkEligibility } from "@/trigger/eligibility";

/**
 * Asks the background job to re-check a user's eligibility. Marks the affected
 * results as "checking" (requested after the last evaluation) so pages can show
 * it, and debounces per user so a burst of changes becomes one run.
 *
 * Never throws: a failed request only means the daily re-check catches up.
 */
export async function requestEligibilityCheck(userId: string, programmeId?: string): Promise<boolean> {
  const admin = createAdminClient();
  const now = new Date().toISOString();
  try {
    if (programmeId) {
      // Upsert only these columns: an existing result stays visible while it is re-checked.
      await admin.from("eligibility_evaluations").upsert({ user_id: userId, programme_id: programmeId, requested_at: now, error: null }, { onConflict: "user_id,programme_id" });
    } else {
      await admin.from("eligibility_evaluations").update({ requested_at: now, error: null }).eq("user_id", userId);
    }
    await tasks.trigger<typeof checkEligibility>("check-eligibility", { userId }, { debounce: { key: `eligibility-${userId}`, delay: "10s" } });
    return true;
  } catch (error) {
    console.error("could not request an eligibility check", error);
    return false;
  }
}
