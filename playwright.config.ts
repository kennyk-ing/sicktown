import { defineConfig, devices } from "@playwright/test";
import { loadTestEnv } from "./tests/load-env";

const env = loadTestEnv();
const baseURL = env.BETTER_AUTH_URL;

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
    env: env,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
