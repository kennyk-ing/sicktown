import type { APIResponse } from "@playwright/test";
import { eq } from "drizzle-orm";
import { session } from "#/db/auth-schema";
import type { db } from "#/db/index.server";
import { auditLogs } from "#/db/schema";
import { loadTestEnv } from "../load-env";
import { expect, signInRequest, test } from "./fixtures";

const headers = {
  origin: loadTestEnv().BETTER_AUTH_URL,
};

async function expectRejectedElevation(
  response: APIResponse,
  database: typeof db,
  status: number,
) {
  expect(response.status()).toBe(status);
  expect(response.headers()["set-cookie"]).toBeUndefined();

  expect(await database.select().from(session)).toHaveLength(0);
  expect(await database.select().from(auditLogs)).toHaveLength(0);
}

test("allows a site admin to sign in with elevation", async ({
  request,
  database,
  createAccount,
}) => {
  const account = await createAccount({ role: "admin" });
  const reason = "Technical support";

  const response = await request.post("/api/auth/sign-in/elevated", {
    headers,
    data: {
      email: account.email,
      password: account.password,
      reason,
    },
  });

  await expect(response).toBeOK();

  // A subsequent request must authenticate using the cookie
  // established by elevated sign-in.
  const sessionResponse = await request.get("/api/auth/get-session");

  await expect(sessionResponse).toBeOK();

  const current = await sessionResponse.json();

  expect(current.user.id).toBe(account.id);

  const [storedSession] = await database
    .select()
    .from(session)
    .where(eq(session.id, current.session.id));

  expect(storedSession.userId).toBe(account.id);
  expect(storedSession.leagueAdminElevated).toBe(true);

  const entries = await database.select().from(auditLogs);

  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    actorId: account.id,
    targetId: account.id,
    action: "elevationEnabled",
    elevated: false,
    reason,
    newValue: {
      expiresAt: storedSession.expiresAt.toISOString(),
    },
  });
});

for (const role of [
  "user",
  "scorekeeper",
  "tournamentDirector",
  "leagueAdmin",
] as const) {
  test(`denies elevation for ${role}`, async ({
    request,
    database,
    createAccount,
  }) => {
    const account = await createAccount({ role });

    const response = await request.post("/api/auth/sign-in/elevated", {
      headers,
      data: {
        email: account.email,
        password: account.password,
        reason: "Technical support",
      },
    });

    await expectRejectedElevation(response, database, 403);
  });
}

test("rejects elevation with an incorrect password", async ({
  request,
  database,
  createAccount,
}) => {
  const account = await createAccount({ role: "admin" });

  const response = await request.post("/api/auth/sign-in/elevated", {
    headers,
    data: {
      email: account.email,
      password: "Incorrect-password-123!",
      reason: "Technical support",
    },
  });

  await expectRejectedElevation(response, database, 401);
});

for (const { description, fields } of [
  {
    description: "a missing reason",
    fields: {},
  },
  {
    description: "a blank reason",
    fields: { reason: "   " },
  },
  {
    description: "a client-supplied session ID",
    fields: {
      reason: "Technical support",
      sessionId: "another-session",
    },
  },
]) {
  test(`rejects elevation with ${description}`, async ({
    request,
    database,
    createAccount,
  }) => {
    const account = await createAccount({ role: "admin" });

    const response = await request.post("/api/auth/sign-in/elevated", {
      headers,
      data: {
        email: account.email,
        password: account.password,
        ...fields,
      },
    });

    await expectRejectedElevation(response, database, 400);
  });
}

test("rejects elevated sign-in from an untrusted origin", async ({
  request,
  database,
  createAccount,
}) => {
  const account = await createAccount({ role: "admin" });

  const response = await request.post("/api/auth/sign-in/elevated", {
    headers: {
      origin: "https://untrusted.example.test",
    },
    data: {
      email: account.email,
      password: account.password,
      reason: "Technical support",
    },
  });

  await expectRejectedElevation(response, database, 403);
});

test("elevates only the newly authenticated session", async ({
  request,
  database,
  createAccount,
}) => {
  const account = await createAccount({ role: "admin" });

  await signInRequest(request, account);

  const [originalSession] = await database
    .select()
    .from(session)
    .where(eq(session.userId, account.id));

  // Send the existing session cookie alongside fresh credentials.
  // Only the session created by this sign-in may receive elevation.
  const response = await request.post("/api/auth/sign-in/elevated", {
    headers,
    data: {
      email: account.email,
      password: account.password,
      reason: "Technical support",
    },
  });

  await expect(response).toBeOK();

  const sessions = await database
    .select()
    .from(session)
    .where(eq(session.userId, account.id));

  expect(sessions).toHaveLength(2);

  const original = sessions.find((s) => s.id === originalSession.id);
  const elevated = sessions.find((s) => s.id !== originalSession.id);

  expect(original?.leagueAdminElevated).toBe(false);
  expect(elevated?.leagueAdminElevated).toBe(true);

  const currentSession = await request.get("/api/auth/get-session");

  await expect(currentSession).toBeOK();

  expect(await currentSession.json()).toMatchObject({
    session: { id: elevated?.id },
  });
});

test("signs out an administrator when the elevated session expires", async ({
  request,
  database,
  createAccount,
}) => {
  const account = await createAccount({ role: "admin" });

  const response = await request.post("/api/auth/sign-in/elevated", {
    headers,
    data: {
      email: account.email,
      password: account.password,
      reason: "Technical support",
    },
  });

  await expect(response).toBeOK();

  const before = await request.get("/api/auth/get-session");

  await expect(before).toBeOK();

  const current = await before.json();

  expect(current.session.leagueAdminElevated).toBe(true);

  // Simulate the three-hour deadline passing while the browser
  // still holds its original authentication cookie.
  await database
    .update(session)
    .set({ expiresAt: new Date(Date.now() - 60_000) })
    .where(eq(session.id, current.session.id));

  const after = await request.get("/api/auth/get-session");

  await expect(after).toBeOK();

  expect(await after.json()).toBeNull();
});
