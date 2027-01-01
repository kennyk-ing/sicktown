import { randomUUID } from "node:crypto";
import {
  type APIRequestContext,
  type BrowserContext,
  test as base,
  expect,
  type Page,
} from "@playwright/test";
import type { Role } from "#/auth/roles";
import type { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { resetTestDatabase } from "../db";
import { loadTestEnv } from "../load-env";
import { verifyTestDatabase } from "../verify-database";

type PlayerFixture = Pick<
  typeof players.$inferInsert,
  "firstName" | "lastName" | "isActive"
>;

type AccountFixture = {
  id: string;
  email: string;
};

type AccountWithPassword = AccountFixture & {
  password: string;
};

type AccountOptions = {
  role: Role;
  linkedPlayer?: PlayerFixture;
};

type Fixtures = {
  requestFor: (account: AccountFixture) => Promise<APIRequestContext>;
  database: typeof db;
  seedPlayers: (records: PlayerFixture[]) => Promise<void>;
  createAccountWithPassword: (
    options: AccountOptions,
  ) => Promise<AccountWithPassword>;
  createAccount: (options: AccountOptions) => Promise<AccountFixture>;
};

type WorkerFixtures = {
  testDb: typeof db;
};

async function createTestAccount(
  database: typeof db,
  { role, linkedPlayer }: AccountOptions,
  password?: string,
): Promise<AccountFixture> {
  const { auth } = await import("#/auth/auth.server");

  const email = `${randomUUID()}@example.test`;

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
  };
}

export const test = base.extend<Fixtures, WorkerFixtures>({
  testDb: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructured fixture dependencies.
    async ({}, use) => {
      // Load the test environment before importing server modules.
      Object.assign(process.env, loadTestEnv());

      const { db } = await import("#/db/index.server");

      try {
        await verifyTestDatabase(db.$client, "integration");
        await use(db);
      } finally {
        await db.$client.end();
      }
    },
    { scope: "worker" },
  ],

  database: [
    async ({ testDb }, use) => {
      await resetTestDatabase(testDb, "integration");

      try {
        await use(testDb);
      } finally {
        await resetTestDatabase(testDb, "integration");
      }
    },
    { auto: true },
  ],

  requestFor: async ({ playwright, baseURL }, use) => {
    const { getTestAuth } = await import("../auth");
    const helpers = await getTestAuth();
    const contexts: APIRequestContext[] = [];

    try {
      await use(async (account) => {
        const cookies = await helpers.getCookies({
          userId: account.id,
        });

        // Playwright requires complete cookie attributes in storageState.
        const context = await playwright.request.newContext({
          baseURL,
          storageState: {
            cookies: cookies.map((cookie) => ({
              ...cookie,
              expires: cookie.expires ?? -1,
              httpOnly: cookie.httpOnly ?? true,
              secure: cookie.secure ?? false,
              sameSite: cookie.sameSite ?? "Lax",
            })),
            origins: [],
          },
        });

        contexts.push(context);
        return context;
      });
    } finally {
      await Promise.all(contexts.map((context) => context.dispose()));
    }
  },

  seedPlayers: async ({ database }, use) => {
    await use(async (records) => {
      await database.insert(players).values(records);
    });
  },

  createAccountWithPassword: async ({ database }, use) => {
    await use(async (options) => {
      const password = "Sicktown-test-password-123!";
      const account = await createTestAccount(database, options, password);

      return { ...account, password };
    });
  },

  createAccount: async ({ database }, use) => {
    await use((options) => createTestAccount(database, options));
  },
});

// Establish a fresh database-backed session without exercising the
// password authentication flow.
export async function authenticateContext(
  context: BrowserContext,
  account: AccountFixture,
) {
  const { getTestAuth } = await import("../auth");
  const helpers = await getTestAuth();

  const cookies = await helpers.getCookies({
    userId: account.id,
  });

  await context.addCookies(cookies);
}

export async function authenticate(page: Page, account: AccountFixture) {
  await authenticateContext(page.context(), account);
}

export async function signInRequest(
  request: APIRequestContext,
  account: AccountWithPassword,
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

export async function signIn(page: Page, account: AccountWithPassword) {
  await signInRequest(page.request, account);
}

export { expect };
