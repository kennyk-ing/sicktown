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
import { getE2eWorker, getE2eWorkerCount } from "#/e2e-workers";
import { resetTestDatabase } from "../db";
import { loadE2eEnv } from "../load-env";
import { verifyTestDatabase } from "../verify-database";

type PlayerFixture = Pick<
  typeof players.$inferInsert,
  "firstName" | "lastName" | "isActive"
>;

type AccountFixture = {
  playerId?: string;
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

// Resolve the URL while a test is running, after Playwright has assigned
// it to a worker. Request helpers and manually created browser contexts
// must use the same server as the standard page and request fixtures.
export function getWorkerBaseURL() {
  return getE2eWorker(test.info().parallelIndex).baseURL;
}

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

  const account: AccountFixture = {
    id: result.user.id,
    email,
  };

  if (linkedPlayer) {
    const [player] = await database
      .insert(players)
      .values({ ...linkedPlayer, userId: account.id })
      .returning({ id: players.id });

    account.playerId = player.id;
  }

  return account;
}

// Account workflows start on the linked player's detail page.
// The account ID and player ID belong to different records.
export async function openLinkedPlayer(page: Page, account: AccountFixture) {
  if (!account.playerId) {
    throw new Error("Expected an account linked to a player");
  }

  await page.goto(`/players/${account.playerId}`);
  return account.playerId;
}

export const test = base.extend<Fixtures, WorkerFixtures>({
  // Playwright uses this URL for relative navigation and API requests.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructured fixture dependencies.
  baseURL: async ({}, use) => {
    await use(getWorkerBaseURL());
  },

  testDb: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructured fixture dependencies.
    async ({}, use, workerInfo) => {
      const index = workerInfo.parallelIndex;
      const workerCount = getE2eWorkerCount();

      // A Playwright CLI override must not start workers for which
      // we have not prepared databases and application servers.
      if (workerInfo.config.workers > workerCount) {
        throw new Error(
          "Use SICKTOWN_E2E_WORKERS to increase the Playwright worker count",
        );
      }

      // Server modules initialize their database and authentication
      // instances when imported. Configure this worker first.
      Object.assign(process.env, loadE2eEnv(index));

      const { db } = await import("#/db/index.server");

      try {
        await verifyTestDatabase(db.$client, index);
        await use(db);
      } finally {
        await db.$client.end();
      }
    },
    { scope: "worker" },
  ],

  database: [
    async ({ testDb }, use, testInfo) => {
      const index = testInfo.parallelIndex;

      await resetTestDatabase(testDb, index);

      try {
        await use(testDb);
      } finally {
        await resetTestDatabase(testDb, index);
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

// Use with test.beforeEach when every test starts as a fresh site admin.
export async function authenticateAdmin({
  page,
  createAccount,
}: {
  page: Page;
  createAccount: Fixtures["createAccount"];
}) {
  const account = await createAccount({ role: "admin" });
  await authenticate(page, account);
}

export async function signInRequest(
  request: APIRequestContext,
  account: AccountWithPassword,
) {
  const response = await request.post("/api/auth/sign-in/email", {
    headers: {
      origin: getWorkerBaseURL(),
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
