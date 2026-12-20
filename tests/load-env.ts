import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { testEnvSchema } from "../src/env.schema.ts";

export function loadTestEnv() {
  return testEnvSchema.parse(parse(readFileSync(".env.test")));
}
