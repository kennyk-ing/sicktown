import { defineConfig } from "drizzle-kit";
import { loadTestEnv } from "./tests/load-env";

const env = loadTestEnv();

export default defineConfig({
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: env.DATABASE_URL,
  },
});
