import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/daemon/test/**/*.test.ts", "apps/web/test/**/*.test.ts", "apps/desktop/test/**/*.test.ts"],
    testTimeout: 30000,
    pool: "forks",
    // No test is ever on the shared network: without this a copy with no cloud would reach the real one.
    env: { EGG_NETWORK_URL: "" },
  },
});
