import { randomUUID } from "node:crypto";
import {
  type APIRequestContext,
  test as base,
  expect,
  type Page,
} from "@playwright/test";
import type { Role } from "#/auth/roles";
import type { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { resetTestDatabase, verifyTestDatabase } from "../db";
import { loadTestEnv } from "../load-env";

type PlayerFixture = Pick<
  typeof players.$inferInsert,
  "firstName" | "lastName" | "isActive"
>;

type AccountFixture = {
  id: string;
  email: string;
  password: string;
};

type AccountOptions = {
  role: Role;
  linkedPlayer?: PlayerFixture;
};

type Fixtures = {
  database: typeof db;
  seedPlayers: (records: PlayerFixture[]) => Promise<void>;
  createAccount: (options: AccountOptions) => Promise<AccountFixture>;
};

type WorkerFixtures = {
  testDb: typeof db;
};

export const test = base.extend<Fixtures, WorkerFixtures>({
  testDb: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructured fixture dependencies.
    async ({}, use) => {
      // Load the test environment before importing server modules.
      Object.assign(process.env, loadTestEnv());

      const { db } = await import("#/db/index.server");

      try {
        await verifyTestDatabase(db.$client);
        await use(db);
      } finally {
        await db.$client.end();
      }
    },
    { scope: "worker" },
  ],

  database: [
    async ({ testDb }, use) => {
      await resetTestDatabase(testDb);

      try {
        await use(testDb);
      } finally {
        await resetTestDatabase(testDb);
      }
    },
    { auto: true },
  ],

  seedPlayers: async ({ database }, use) => {
    await use(async (records) => {
      await database.insert(players).values(records);
    });
  },

  createAccount: async ({ database }, use) => {
    const { auth } = await import("#/auth/auth.server");

    await use(async ({ role, linkedPlayer }) => {
      const email = `${randomUUID()}@example.test`;
      const password = "Sicktown-test-password-123!";

      const result = await auth.api.createUser({
        body: {
          name: "Test User",
          email,
          password,
          role,
        },
      });

      if (linkedPlayer) {
        await database.insert(players).values({
          ...linkedPlayer,
          userId: result.user.id,
        });
      }

      return {
        id: result.user.id,
        email,
        password,
      };
    });
  },
});

export async function signInRequest(
  request: APIRequestContext,
  account: AccountFixture,
) {
  const response = await request.post("/api/auth/sign-in/email", {
    headers: {
      origin: loadTestEnv().BETTER_AUTH_URL,
    },
    data: {
      email: account.email,
      password: account.password,
    },
  });

  await expect(response).toBeOK();
}

export async function signIn(page: Page, account: AccountFixture) {
  await signInRequest(page.request, account);
}

export { expect };
