import { eq } from "drizzle-orm";
import { session, user } from "#/db/auth-schema";
import { players } from "#/db/schema";
import { expect, getWorkerBaseURL, signInRequest, test } from "./fixtures";

function authHeaders() {
  return { origin: getWorkerBaseURL() };
}

test("rejects public account registration", async ({ request, database }) => {
  const response = await request.post("/api/auth/sign-up/email", {
    headers: authHeaders(),
    data: {
      name: "Unauthorized User",
      email: "unauthorized@example.test",
      password: "Sicktown-test-password-123!",
    },
  });

  expect(response.status()).toBe(404);

  // Rejected registration must not create an account.
  expect(await database.select().from(user)).toHaveLength(0);
});

test("prevents users from promoting themselves to administrator", async ({
  requestFor,
  database,
  createAccount,
}) => {
  const account = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const request = await requestFor(account);

  const response = await request.post("/api/auth/admin/set-role", {
    headers: authHeaders(),
    data: {
      userId: account.id,
      role: "admin",
    },
  });

  expect(response.status()).toBe(404);

  const [storedUser] = await database
    .select()
    .from(user)
    .where(eq(user.id, account.id));

  expect(storedUser?.role).toBe("user");
});

test("blocks direct role changes through Better Auth endpoints", async ({
  requestFor,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const account = await createAccount({ role: "user" });

  const request = await requestFor(administrator);

  const response = await request.post("/api/auth/admin/set-role", {
    headers: authHeaders(),
    data: {
      userId: account.id,
      role: "admin",
    },
  });

  expect(response.status()).toBe(404);

  const [storedUser] = await database
    .select()
    .from(user)
    .where(eq(user.id, account.id));

  expect(storedUser?.role).toBe("user");
});

test("disables direct account management endpoints", async ({
  requestFor,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const account = await createAccount({ role: "user" });

  const request = await requestFor(administrator);

  // Account creation must use Sicktown's application workflow.
  const createResponse = await request.post("/api/auth/admin/create-user", {
    headers: authHeaders(),
    data: {
      name: "Unauthorized Account",
      email: "unauthorized@example.test",
      password: "Sicktown-test-password-123!",
      role: "user",
    },
  });

  expect(createResponse.status()).toBe(404);

  // League bans apply to players. Direct account bans must remain disabled.
  for (const action of ["ban-user", "unban-user"]) {
    const response = await request.post(`/api/auth/admin/${action}`, {
      headers: authHeaders(),
      data: { userId: account.id },
    });

    expect(response.status()).toBe(404);
  }

  // Verify the rejected operations had no database side effects.
  expect(await database.select().from(user)).toHaveLength(2);

  const [storedUser] = await database
    .select()
    .from(user)
    .where(eq(user.id, account.id));

  expect(storedUser?.banned).toBe(false);
});

test("blocks direct administrative account and session endpoints", async ({
  requestFor,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const target = await createAccount({ role: "admin" });

  const request = await requestFor(administrator);
  const targetRequest = await requestFor(target);

  const [targetSession] = await database
    .select()
    .from(session)
    .where(eq(session.userId, target.id));

  if (!targetSession) {
    throw new Error("Expected target session to exist");
  }

  const listResponse = await request.get("/api/auth/admin/list-users", {
    headers: authHeaders(),
  });

  expect(listResponse.status()).toBe(404);

  const getResponse = await request.get("/api/auth/admin/get-user", {
    headers: authHeaders(),
    params: { id: target.id },
  });

  expect(getResponse.status()).toBe(404);

  const revokeResponse = await request.post(
    "/api/auth/admin/revoke-user-session",
    {
      headers: authHeaders(),
      data: { sessionToken: targetSession.token },
    },
  );

  expect(revokeResponse.status()).toBe(404);

  const revokeAllResponse = await request.post(
    "/api/auth/admin/revoke-user-sessions",
    {
      headers: authHeaders(),
      data: { userId: target.id },
    },
  );

  expect(revokeAllResponse.status()).toBe(404);

  expect(
    await database.select().from(session).where(eq(session.userId, target.id)),
  ).toEqual([targetSession]);

  const activeSession = await targetRequest.get("/api/auth/get-session");

  await expect(activeSession).toBeOK();

  expect(await activeSession.json()).toMatchObject({
    user: { id: target.id },
  });
});

test("blocks authentication endpoints outside the allowlist", async ({
  requestFor,
  database,
  createAccount,
}) => {
  const account = await createAccount({ role: "user" });

  const request = await requestFor(account);

  const response = await request.post("/api/auth/update-user", {
    headers: authHeaders(),
    data: {
      name: "Unauthorized Change",
    },
  });

  expect(response.status()).toBe(404);

  const [storedUser] = await database
    .select()
    .from(user)
    .where(eq(user.id, account.id));

  expect(storedUser?.name).toBe("Test User");
});

test("denies sign-in during a player ban and allows it after reinstatement", async ({
  request,
  database,
  createAccountWithPassword,
}) => {
  const account = await createAccountWithPassword({
    role: "user",
    linkedPlayer: { firstName: "John", lastName: "Smith" },
  });
  const linkedPlayer = eq(players.userId, account.id);

  await database
    .update(players)
    .set({ bannedAt: new Date() })
    .where(linkedPlayer);

  const response = await request.post("/api/auth/sign-in/email", {
    headers: authHeaders(),
    data: { email: account.email, password: account.password },
  });

  expect(response.status()).toBe(403);
  expect(await response.json()).toMatchObject({
    message: "Unable to sign in.",
  });
  expect(
    await database.select().from(session).where(eq(session.userId, account.id)),
  ).toHaveLength(0);

  await database.update(players).set({ bannedAt: null }).where(linkedPlayer);
  await signInRequest(request, account);
});
