import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { getE2eWorker } from "../src/e2e-workers.ts";
import { e2eEnvSchema, testEnvSchema } from "../src/env.schema.ts";

export function loadTestEnv() {
  return testEnvSchema.parse(parse(readFileSync(".env.test")));
}

export function loadE2eEnv(index: number) {
  const env = loadTestEnv();
  const worker = getE2eWorker(index);
  const databaseUrl = new URL(env.DATABASE_URL);

  // Preserve the validated connection credentials and PostgreSQL port.
  databaseUrl.pathname = `/${worker.databaseName}`;

  return e2eEnvSchema.parse({
    ...env,
    DATABASE_URL: databaseUrl.href,
    BETTER_AUTH_URL: worker.baseURL,
  });
}
