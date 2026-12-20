import { describe, expect, it } from "vitest";
import { parseServerEnv, testEnvSchema } from "./env.schema";

const testEnv = {
  DATABASE_URL: "postgresql://sicktown_test@127.0.0.1:5432/sicktown_test",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://localhost:18744",
};

const productionEnv = {
  DATABASE_URL: "postgresql://sicktown@db.example.com/sicktown",
  BETTER_AUTH_SECRET: "b".repeat(32),
  BETTER_AUTH_URL: "https://sicktown.example.com",
};

describe("server environment", () => {
  it("disables E2E mode by default", () => {
    expect(parseServerEnv(productionEnv).e2e).toBe(false);
  });

  it("disables E2E mode when explicitly set to false", () => {
    expect(
      parseServerEnv({
        ...productionEnv,
        SICKTOWN_E2E: "false",
      }).e2e,
    ).toBe(false);
  });

  it("allows explicit E2E mode with a valid test environment", () => {
    expect(
      parseServerEnv({
        ...testEnv,
        SICKTOWN_E2E: "true",
      }).e2e,
    ).toBe(true);
  });

  it("does not infer E2E mode from test credentials", () => {
    expect(parseServerEnv(testEnv).e2e).toBe(false);
  });

  it("refuses E2E mode with production configuration", () => {
    expect(() =>
      parseServerEnv({
        ...productionEnv,
        SICKTOWN_E2E: "true",
      }),
    ).toThrow();
  });

  it("rejects an unrecognized E2E flag", () => {
    expect(() =>
      parseServerEnv({
        ...testEnv,
        SICKTOWN_E2E: "yes",
      }),
    ).toThrow();
  });
});

describe("test environment safeguards", () => {
  it.each([
    ["database name", "postgresql://sicktown_test@127.0.0.1/sicktown"],
    ["database user", "postgresql://sicktown@127.0.0.1/sicktown_test"],
    ["remote host", "postgresql://sicktown_test@db.example.com/sicktown_test"],
    ["protocol", "https://sicktown_test@127.0.0.1/sicktown_test"],
    [
      "connection parameters",
      "postgresql://sicktown_test@127.0.0.1/sicktown_test?host=remote",
    ],
    ["fragment", "postgresql://sicktown_test@127.0.0.1/sicktown_test#other"],
  ])("rejects an unexpected %s", (_, databaseUrl) => {
    const result = testEnvSchema.safeParse({
      ...testEnv,
      DATABASE_URL: databaseUrl,
    });

    expect(result.success).toBe(false);
  });

  it("rejects the ordinary development server URL", () => {
    const result = testEnvSchema.safeParse({
      ...testEnv,
      BETTER_AUTH_URL: "http://localhost:18743",
    });

    expect(result.success).toBe(false);
  });

  it("only returns explicitly supported test environment variables", () => {
    const result = testEnvSchema.parse({
      ...testEnv,
      SICKTOWN_E2E: "true",
      UNRELATED_SECRET: "sensitive",
    });

    expect(result).toEqual(testEnv);
  });
});
