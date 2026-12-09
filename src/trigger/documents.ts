import { logger, task } from "@trigger.dev/sdk";
import { createDeepseekChat } from "../lib/ai/deepseek";
import { runExtraction } from "../lib/documents/extract-job";
import { createServiceClient } from "../lib/research/service-client";

/** Reads one uploaded academic or English document and stores a draft for the user to review. */
export const extractDocument = task({
  id: "extract-document",
  maxDuration: 300,
  retry: { maxAttempts: 2 },
  queue: { concurrencyLimit: 3 },
  run: async (payload: { documentId: string }) => {
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) throw new Error("DEEPSEEK_API_KEY is not set");
    return runExtraction(
      { db: createServiceClient(), chat: createDeepseekChat(apiKey), log: (m) => logger.info(m) },
      payload.documentId,
    );
  },
});
