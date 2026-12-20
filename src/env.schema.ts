import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
});

// Test infrastructure must only connect to the dedicated local test database.
export const testEnvSchema = envSchema.extend({
  DATABASE_URL: z.string().refine((value) => {
    const url = URL.parse(value);

    return (
      url !== null &&
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      url.hostname === "127.0.0.1" &&
      url.username === "sicktown_test" &&
      url.pathname === "/sicktown_test" &&
      !url.search &&
      !url.hash
    );
  }, "Invalid test database configuration"),

  BETTER_AUTH_URL: z.literal("http://localhost:18744"),
});

const e2eSchema = z.enum(["true", "false"]).default("false");

export function parseServerEnv(input: NodeJS.ProcessEnv) {
  const e2e = e2eSchema.parse(input.SICKTOWN_E2E) === "true";

  // Refuse to start in E2E mode unless all test safeguards are satisfied.
  const schema = e2e ? testEnvSchema : envSchema;

  return {
    ...schema.parse(input),
    e2e,
  };
}
