import { defineConfig } from "vitest/config";

// Integration tests hit the real (hosted) Supabase project using .env.local.
// They create throwaway users/rows and delete them afterwards.
process.loadEnvFile(".env.local");

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
