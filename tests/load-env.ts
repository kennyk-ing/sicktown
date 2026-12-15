import { readFileSync } from "node:fs";
import { parse } from "dotenv";

export function loadTestEnv() {
  const env = parse(readFileSync(".env.test"));
  const { DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL } = env;

  if (!DATABASE_URL) {
    throw new Error("Test database URL is required");
  }

  const url = new URL(DATABASE_URL);

  if (
    url.pathname !== "/sicktown_test" ||
    url.username !== "sicktown_test" ||
    url.hostname !== "127.0.0.1" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Invalid test database configuration");
  }

  if (!BETTER_AUTH_SECRET || BETTER_AUTH_SECRET.length < 32) {
    throw new Error("Invalid test authentication secret");
  }

  if (BETTER_AUTH_URL !== "http://localhost:18744") {
    throw new Error("Invalid test authentication URL");
  }

  return {
    DATABASE_URL,
    BETTER_AUTH_SECRET,
    BETTER_AUTH_URL,
  };
}
