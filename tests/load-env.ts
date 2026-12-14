import { readFileSync } from "node:fs";
import { parse } from "dotenv";

export function loadTestEnv() {
  const env = parse(readFileSync(".env.test"));
  const databaseUrl = env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("Test database URL is required");
  }

  const url = new URL(databaseUrl);

  if (
    url.pathname !== "/sicktown_test" ||
    url.username !== "sicktown_test" ||
    url.hostname !== "127.0.0.1"
  ) {
    throw new Error("Invalid test database configuration");
  }

  return env;
}
