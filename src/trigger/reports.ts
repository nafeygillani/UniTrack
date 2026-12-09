import { logger, task } from "@trigger.dev/sdk";
import { createDeepseekChat } from "../lib/ai/deepseek";
import { createEmailDelivery, emailConfigFromEnv } from "../lib/reports/email";
import { runDailyReports, runOnDemandReport, type JobDeps } from "../lib/reports/jobs";
import { createServiceClient } from "../lib/research/service-client";

function deps(): JobDeps {
  const key = process.env.DEEPSEEK_API_KEY;
  return {
    db: createServiceClient(),
    // Without a key reports are still built, just without the AI summary.
    chat: key ? createDeepseekChat(key) : null,
    log: (message) => logger.info(message),
  };
}

/**
 * After the daily research run: change alerts, deadline reminders and, for
 * users whose programmes changed, a daily report. Safe to re-run.
 */
export const dailyReports = task({
  id: "daily-reports",
  maxDuration: 1800,
  retry: { maxAttempts: 2 },
  run: async () => {
    const base = deps();
    const email = emailConfigFromEnv();
    if (!email) logger.warn("RESEND_API_KEY is not set: notifications are saved in the app but not emailed");
    const result = await runDailyReports({ ...base, deliver: email ? createEmailDelivery(base.db, email, base.log) : undefined });
    logger.info("Daily reports finished", result);
    return result;
  },
});

export type GenerateReportPayload = { reportId: string };

/** Builds one report a user requested (a QUEUED row in reports). */
export const generateReport = task({
  id: "generate-report",
  maxDuration: 600,
  retry: { maxAttempts: 2 },
  run: async (payload: GenerateReportPayload) => {
    const result = await runOnDemandReport(deps(), payload.reportId);
    logger.info(`Report ${payload.reportId}: ${result.status}`);
    return result;
  },
});
