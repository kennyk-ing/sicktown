import { defineConfig } from "vitest/config";
import { loadTestEnv } from "./tests/load-env.ts";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    include: ["src/**/*.integration.test.ts"],
    env: loadTestEnv(),
    setupFiles: ["./tests/setup-db.ts"],
    fileParallelism: false,
  },
});
