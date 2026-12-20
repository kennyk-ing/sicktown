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
    trace: process.env.CI ? "retain-on-failure" : "off",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  webServer: {
    command:
      "pnpm build && pnpm preview --host localhost --port 18744 --strictPort",
    url: baseURL,
    env: {
      ...env,
      SICKTOWN_E2E: "true",
    },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
