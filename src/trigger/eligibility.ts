import { logger, task } from "@trigger.dev/sdk";
import { createDeepseekChat } from "../lib/ai/deepseek";
import { refreshEligibility } from "../lib/eligibility/job";
import { createServiceClient } from "../lib/research/service-client";

/**
 * Re-checks one user's eligibility for their tracked programmes (and any they
 * asked to check). Triggered with a per-user debounce, so a burst of profile
 * saves or tracking changes becomes one run.
 */
export const checkEligibility = task({
  id: "check-eligibility",
  maxDuration: 600,
  retry: { maxAttempts: 2 },
  queue: { concurrencyLimit: 3 },
  run: async (payload: { userId: string }) => {
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) throw new Error("DEEPSEEK_API_KEY is not set");
    const summary = await refreshEligibility({ db: createServiceClient(), chat: createDeepseekChat(apiKey), log: (m) => logger.info(m) }, payload.userId);
    if (summary.failed) logger.warn(`${summary.failed} programmes could not be checked`, summary);
    return summary;
  },
});

/** After the daily research: re-check everyone who tracks or checked a programme. */
export const dailyEligibility = task({
  id: "daily-eligibility",
  maxDuration: 1800,
  run: async () => {
    const db = createServiceClient();
    const [tracked, checked] = await Promise.all([
      db.from("user_programmes").select("user_id").neq("tracking_status", "ARCHIVED"),
      db.from("eligibility_evaluations").select("user_id"),
    ]);
    if (tracked.error) throw new Error(`Could not load trackers: ${tracked.error.message}`);
    if (checked.error) throw new Error(`Could not load evaluations: ${checked.error.message}`);
    const users = [...new Set([...tracked.data, ...checked.data].map((r) => r.user_id))];
    const day = new Date().toISOString().slice(0, 10);
    if (users.length) {
      await checkEligibility.batchTrigger(users.map((userId) => ({ payload: { userId }, options: { idempotencyKey: `eligibility-${userId}-${day}` } })));
    }
    return { users: users.length };
  },
});
