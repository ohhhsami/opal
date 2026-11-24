// The worker's logic is tested as plain modules under Node, with SQLite behind the same seam the object uses.
// (@cloudflare/vitest-pool-workers 0.23 needs vitest 4; the repo is on vitest 5.)
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["test/**/*.test.ts"], environment: "node" } });
