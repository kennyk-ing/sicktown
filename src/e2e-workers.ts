// Each Playwright worker needs its own database and application server
// so that resetting one worker's database cannot interfere with another.
export const maxE2eWorkers = 8;

// Generate the available configurations using zero-based indexes to
// match Playwright's parallelIndex.
//
// Worker 0 uses sicktown_test_e2e_0 and http://localhost:18744.
// Worker 1 uses sicktown_test_e2e_1 and http://localhost:18745.
export const e2eWorkers = Array.from({ length: maxE2eWorkers }, (_, index) => {
  const port = 18744 + index;

  return {
    databaseName: `sicktown_test_e2e_${index}`,
    port,
    baseURL: `http://localhost:${port}`,
  };
});

export function getE2eWorker(index: number) {
  // Reject invalid indexes before using them to select a database.
  if (!Number.isInteger(index) || index < 0 || index >= maxE2eWorkers) {
    throw new Error(`Invalid E2E worker index: ${index}`);
  }

  return e2eWorkers[index];
}

// Migrations and Playwright must agree on how many databases and
// application servers to prepare for the current test run.
export function getE2eWorkerCount(env: NodeJS.ProcessEnv = process.env) {
  const value = env.SICKTOWN_E2E_WORKERS;

  // Local benchmarks favored six workers. Keep CI conservative until
  // we have measurements from the actual runner.
  if (value === undefined) {
    return env.CI ? 1 : 6;
  }

  const count = Number(value);

  if (!Number.isInteger(count) || count < 1 || count > maxE2eWorkers) {
    throw new Error(
      `SICKTOWN_E2E_WORKERS must be an integer between 1 and ${maxE2eWorkers}`,
    );
  }

  return count;
}
