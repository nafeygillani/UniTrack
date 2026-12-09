import { defineConfig } from "@trigger.dev/sdk";

export default defineConfig({
  // Not a secret: the project ref from the Trigger.dev dashboard (Project settings).
  project: "proj_suackiadeegouamjdqzb",
  dirs: ["./src/trigger"],
  runtime: "node-24",
  // Small machines are enough: the work is waiting on web pages and the DeepSeek API.
  machine: "small-1x",
  maxDuration: 3600,
  retries: {
    enabledInDev: false,
    default: { maxAttempts: 2, minTimeoutInMs: 5_000, maxTimeoutInMs: 60_000, factor: 2, randomize: true },
  },
});
