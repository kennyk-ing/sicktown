import { defineConfig, devices } from "@playwright/test";
import { loadTestEnv } from "./tests/load-env";

const baseURL = "http://localhost:18744";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: "list",

  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  webServer: {
    command: "pnpm exec vite dev --host localhost --port 18744 --strictPort",
    url: baseURL,
    env: loadTestEnv(),
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
