import { logger, schedules, task } from "@trigger.dev/sdk";
import { createDeepseekChat } from "../lib/ai/deepseek";
import { researchSources, type SourceOutcome } from "../lib/research/pipeline";
import { createServiceClient } from "../lib/research/service-client";
import { dailyEligibility } from "./eligibility";
import { dailyReports } from "./reports";

export type ResearchPayload = {
  /** Programmes to check; all their active sources are read. */
  programmeIds?: string[];
  /** Or specific sources only. */
  sourceIds?: string[];
  /** Re-read pages even if their text has not changed. */
  force?: boolean;
  trigger?: "SCHEDULE" | "MANUAL" | "INGEST";
};

/** Fails early with the real network cause (DNS, TLS, refused) instead of supabase-js's bare "fetch failed". */
async function checkSupabaseReachable() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set in this Trigger.dev environment");
  try {
    await fetch(new URL("/auth/v1/health", url), { signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    const cause = error instanceof Error ? (error.cause as { code?: string; message?: string } | undefined) : undefined;
    throw new Error(`Cannot reach Supabase at ${new URL(url).host}: ${error instanceof Error ? error.message : error}${cause ? ` (${cause.code ?? ""} ${cause.message ?? ""})` : ""}`);
  }
}

function summarise(outcomes: SourceOutcome[]) {
  const count = (status: SourceOutcome["status"]) => outcomes.filter((o) => o.status === status).length;
  return {
    sources: outcomes.length,
    read: count("UPDATED"),
    unchanged: count("UNCHANGED"),
    failed: count("FAILED"),
    skipped: count("SKIPPED"),
    factsChanged: outcomes.reduce((n, o) => n + o.changes, 0),
    failures: outcomes.filter((o) => o.status === "FAILED").map((o) => `${o.programme} · ${o.url} · ${o.detail}`),
  };
}

/**
 * Checks the official pages of some programmes. One page failing never fails
 * the run: it is recorded on the source and retried next time.
 */
export const researchProgrammes = task({
  id: "research-programmes",
  // At most 3 universities at once, so no site sees a burst of requests.
  concurrency: { total: 3 },
  maxDuration: 1800,
  retry: { maxAttempts: 2 },
  run: async (payload: ResearchPayload) => {
    const deepseekApiKey = process.env.DEEPSEEK_API_KEY;
    if (!deepseekApiKey) throw new Error("DEEPSEEK_API_KEY is not set in this Trigger.dev environment");
    await checkSupabaseReachable();

    const outcomes = await researchSources(
      { db: createServiceClient(), chat: createDeepseekChat(deepseekApiKey), deepseekApiKey, log: (message) => logger.info(message) },
      { programmeIds: payload.programmeIds, sourceIds: payload.sourceIds, force: payload.force, trigger: payload.trigger ?? "MANUAL" },
    );
    const summary = summarise(outcomes);
    if (summary.failed > 0) logger.warn(`${summary.failed} pages could not be checked`, { failures: summary.failures });
    return summary;
  },
});

/**
 * Daily check of every active programme at 05:00 UTC (off-peak DeepSeek
 * pricing, which ends at 06:00 UTC). One child run per university.
 */
export const dailyResearch = schedules.task({
  id: "daily-research",
  cron: {
    pattern: "0 5 * * *",
    timezone: "UTC",
    // Trigger.dev spreads scheduled runs over 60 minutes by default; keep it inside the off-peak hour.
    window: "15m",
    environments: ["PRODUCTION"],
  },
  maxDuration: 3600,
  run: async () => {
    const db = createServiceClient();
    // Unverified programmes are checked too: that is how they get verified.
    const { data, error } = await db.from("programmes").select("id, university_id").in("status", ["UNVERIFIED", "ACTIVE"]);
    if (error) throw new Error(`Could not load programmes: ${error.message}`);

    const byUniversity = new Map<string, string[]>();
    for (const programme of data ?? []) {
      byUniversity.set(programme.university_id, [...(byUniversity.get(programme.university_id) ?? []), programme.id]);
    }

    const results = await researchProgrammes.batchTriggerAndWait(
      [...byUniversity.values()].map((programmeIds) => ({ payload: { programmeIds, trigger: "SCHEDULE" as const } })),
    );

    const totals = { universities: results.runs.length, runsFailed: 0, sources: 0, read: 0, unchanged: 0, failed: 0, factsChanged: 0 };
    for (const run of results.runs) {
      if (!run.ok) {
        totals.runsFailed++;
        continue;
      }
      totals.sources += run.output.sources;
      totals.read += run.output.read;
      totals.unchanged += run.output.unchanged;
      totals.failed += run.output.failed;
      totals.factsChanged += run.output.factsChanged;
    }
    logger.info("Daily research finished", totals);
    // Alerts and reports use whatever was checked, even if some universities failed.
    await dailyReports.trigger(undefined, { idempotencyKey: `daily-reports-${new Date().toISOString().slice(0, 10)}` });
    // Requirements may have changed: re-check eligibility (rules are only re-read for changed requirements).
    await dailyEligibility.trigger(undefined, { idempotencyKey: `daily-eligibility-${new Date().toISOString().slice(0, 10)}` });
    // A whole university run failing (not just a page) is worth an alert.
    if (totals.runsFailed > 0) throw new Error(`${totals.runsFailed} of ${totals.universities} university runs failed`);
    return totals;
  },
});
