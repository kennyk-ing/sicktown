import { z } from "zod";
import { e2eWorkers } from "./e2e-workers.ts";

// All application environments require these three variables.
// Testing environments extend this schema with additional restrictions.
const envSchema = z.object({
  DATABASE_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
});

// Both integration and browser tests routinely truncate database tables.
// Restrict all test connections to our local PostgreSQL test role.
//
// Each testing environment validates its permitted database names below.
const testDatabaseUrl = z.string().refine((value) => {
  const url = URL.parse(value);

  return (
    url !== null &&
    ["postgres:", "postgresql:"].includes(url.protocol) &&
    url.hostname === "127.0.0.1" &&
    url.username === "sicktown_test" &&
    !url.search &&
    !url.hash
  );
}, "Invalid test database configuration");

// Integration tests use a single dedicated database.
//
// This also validates .env.test before we derive individual Playwright
// worker configurations from its connection credentials.
export const testEnvSchema = envSchema.extend({
  DATABASE_URL: testDatabaseUrl.refine(
    (value) => URL.parse(value)?.pathname === "/sicktown_test",
    "Expected the integration test database",
  ),
  BETTER_AUTH_URL: z.literal("http://localhost:18744"),
});

// Browser tests use one database and application server per worker.
export const e2eEnvSchema = envSchema
  .extend({
    DATABASE_URL: testDatabaseUrl,
  })
  .refine((env) => {
    const database = URL.parse(env.DATABASE_URL);

    // Validate these values together. Both could be legitimate test
    // settings individually but belong to different workers.
    return e2eWorkers.some(
      (worker) =>
        database?.pathname === `/${worker.databaseName}` &&
        env.BETTER_AUTH_URL === worker.baseURL,
    );
  }, "Invalid E2E database and server combination");

// E2E mode must be explicitly enabled. Reject unrecognized values so
// that a configuration typo cannot silently change server behavior.
const e2eFlagSchema = z.enum(["true", "false"]).default("false");

export function parseServerEnv(input: NodeJS.ProcessEnv) {
  const e2e = e2eFlagSchema.parse(input.SICKTOWN_E2E) === "true";

  // E2E mode changes authentication rate limits, so the server must
  // refuse to start unless the test environment safeguards are satisfied.
  const schema = e2e ? testEnvSchema : envSchema;

  return {
    ...schema.parse(input),
    e2e,
  };
}
