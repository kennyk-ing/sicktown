import { describe, expect, it } from "vitest";
import { getE2eWorker, getE2eWorkerCount } from "./e2e-workers";
import { e2eEnvSchema, parseServerEnv, testEnvSchema } from "./env.schema";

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

  it("allows explicit E2E mode with a valid worker environment", () => {
    expect(
      parseServerEnv({
        ...testEnv,
        DATABASE_URL:
          "postgresql://sicktown_test@127.0.0.1:5432/sicktown_test_e2e_0",
        SICKTOWN_E2E: "true",
      }).e2e,
    ).toBe(true);
  });

  it("refuses E2E mode with the integration database", () => {
    expect(() =>
      parseServerEnv({
        ...testEnv,
        SICKTOWN_E2E: "true",
      }),
    ).toThrow();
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

describe("E2E worker configuration", () => {
  it("defaults to six workers locally", () => {
    expect(getE2eWorkerCount({})).toBe(6);
  });

  it("defaults to one worker in CI", () => {
    expect(getE2eWorkerCount({ CI: "true" })).toBe(1);
  });

  it("allows an explicit worker count in CI", () => {
    expect(getE2eWorkerCount({ CI: "true", SICKTOWN_E2E_WORKERS: "2" })).toBe(
      2,
    );
  });

  it.each(["1", "4", "8"])("accepts a worker count of %s", (value) => {
    expect(getE2eWorkerCount({ SICKTOWN_E2E_WORKERS: value })).toBe(
      Number(value),
    );
  });

  it.each([
    "",
    "0",
    "-1",
    "9",
    "1.5",
    "invalid",
    "Infinity",
  ])("rejects an invalid worker count of %s", (value) => {
    expect(() => getE2eWorkerCount({ SICKTOWN_E2E_WORKERS: value })).toThrow(
      "SICKTOWN_E2E_WORKERS must be an integer",
    );
  });

  it.each([
    [0, "sicktown_test_e2e_0", 18744],
    [3, "sicktown_test_e2e_3", 18747],
    [7, "sicktown_test_e2e_7", 18751],
  ])("assigns worker %i its database and server", (index, databaseName, port) => {
    expect(getE2eWorker(index)).toEqual({
      databaseName,
      port,
      baseURL: `http://localhost:${port}`,
    });
  });

  it.each([
    -1,
    8,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])("rejects invalid worker index %s", (index) => {
    expect(() => getE2eWorker(index)).toThrow("Invalid E2E worker index");
  });
});

describe("E2E environment safeguards", () => {
  const workerEnv = {
    ...testEnv,
    DATABASE_URL:
      "postgresql://sicktown_test@127.0.0.1:5432/sicktown_test_e2e_0",
  };

  it("accepts a matching worker database and server", () => {
    expect(e2eEnvSchema.parse(workerEnv)).toEqual(workerEnv);
  });

  it("accepts the highest configured worker", () => {
    const env = {
      ...workerEnv,
      DATABASE_URL:
        "postgresql://sicktown_test@127.0.0.1:5432/sicktown_test_e2e_7",
      BETTER_AUTH_URL: "http://localhost:18751",
    };

    expect(e2eEnvSchema.parse(env)).toEqual(env);
  });

  it("rejects the integration database", () => {
    expect(e2eEnvSchema.safeParse(testEnv).success).toBe(false);
  });

  it("rejects a browser database for integration testing", () => {
    expect(testEnvSchema.safeParse(workerEnv).success).toBe(false);
  });

  it("rejects a database and server assigned to different workers", () => {
    const result = e2eEnvSchema.safeParse({
      ...workerEnv,
      BETTER_AUTH_URL: "http://localhost:18745",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an unconfigured worker", () => {
    const result = e2eEnvSchema.safeParse({
      ...workerEnv,
      DATABASE_URL:
        "postgresql://sicktown_test@127.0.0.1:5432/sicktown_test_e2e_8",
      BETTER_AUTH_URL: "http://localhost:18752",
    });

    expect(result.success).toBe(false);
  });

  it.each([
    ["development database", "postgresql://sicktown_test@127.0.0.1/sicktown"],
    ["unexpected user", "postgresql://sicktown@127.0.0.1/sicktown_test_e2e_0"],
    [
      "remote host",
      "postgresql://sicktown_test@db.example.com/sicktown_test_e2e_0",
    ],
    [
      "connection parameters",
      "postgresql://sicktown_test@127.0.0.1/sicktown_test_e2e_0?host=remote",
    ],
  ])("rejects an E2E connection with %s", (_, databaseUrl) => {
    const result = e2eEnvSchema.safeParse({
      ...workerEnv,
      DATABASE_URL: databaseUrl,
    });

    expect(result.success).toBe(false);
  });
});
