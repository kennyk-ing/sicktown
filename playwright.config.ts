import { defineConfig, devices } from "@playwright/test";
import { e2eWorkers, getE2eWorkerCount } from "./src/e2e-workers";
import { loadE2eEnv } from "./tests/load-env";

const workerCount = getE2eWorkerCount(process.env.SICKTOWN_E2E_WORKERS);

export default defineConfig({
  testDir: "./tests/e2e",
  workers: workerCount,
  forbidOnly: !!process.env.CI,
  reporter: "list",

  use: {
    trace: process.env.CI ? "retain-on-failure" : "off",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  // All preview servers serve the same production build. Each process
  // receives its own database connection and authentication URL.
  webServer: e2eWorkers.slice(0, workerCount).map((worker, index) => ({
    // Vite normally prevents multiple preview servers for the same project.
    command: `pnpm preview --host localhost --port ${worker.port} --strictPort --bypass-lock`,
    url: worker.baseURL,
    env: {
      ...loadE2eEnv(index),
      SICKTOWN_E2E: "true",
    },
    reuseExistingServer: false,
    timeout: 60_000,
  })),
});
