import { eq } from "drizzle-orm";
import { session, user } from "#/db/auth-schema";
import { loadTestEnv } from "../load-env";
import { expect, signIn, signInRequest, test } from "./fixtures";

const headers = {
  origin: loadTestEnv().BETTER_AUTH_URL,
};

test("rejects public account registration", async ({ page, database }) => {
  const response = await page.request.post("/api/auth/sign-up/email", {
    headers,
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
  page,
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

  await signIn(page, account);

  const response = await page.request.post("/api/auth/admin/set-role", {
    headers,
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

for (const role of ["user", "admin"] as const) {
  test(`prevents ${role} from setting elevation during ordinary sign-in`, async ({
    request,
    database,
    createAccount,
  }) => {
    const account = await createAccount({ role });

    // Simulate a client attempting to supply a server-controlled
    // session property alongside valid sign-in credentials.
    const response = await request.post("/api/auth/sign-in/email", {
      headers,
      data: {
        email: account.email,
        password: account.password,
        leagueAdminElevatedUntil: new Date(
          Date.now() + 3_600_000,
        ).toISOString(),
      },
    });

    await expect(response).toBeOK();

    const [storedSession] = await database
      .select()
      .from(session)
      .where(eq(session.userId, account.id));

    expect(storedSession.leagueAdminElevatedUntil).toBeNull();
  });
}

test("prevents administrators from changing account roles", async ({
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const account = await createAccount({ role: "user" });

  await signIn(page, administrator);

  const response = await page.request.post("/api/auth/admin/set-role", {
    headers,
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
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const account = await createAccount({ role: "user" });

  await signIn(page, administrator);

  // Account creation must use Sicktown's application workflow.
  const createResponse = await page.request.post(
    "/api/auth/admin/create-user",
    {
      headers,
      data: {
        name: "Unauthorized Account",
        email: "unauthorized@example.test",
        password: "Sicktown-test-password-123!",
        role: "user",
      },
    },
  );

  expect(createResponse.status()).toBe(404);

  // Account suspension and reinstatement must use application workflows.
  for (const action of ["ban-user", "unban-user"]) {
    const response = await page.request.post(`/api/auth/admin/${action}`, {
      headers,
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

test("denies unused administrative account and session permissions", async ({
  page,
  request,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const target = await createAccount({ role: "admin" });

  await signIn(page, administrator);
  await signInRequest(request, target);

  const [targetSession] = await database
    .select()
    .from(session)
    .where(eq(session.userId, target.id));

  if (!targetSession) {
    throw new Error("Expected target session to exist");
  }

  const listResponse = await page.request.get("/api/auth/admin/list-users", {
    headers,
  });

  expect(listResponse.status()).toBe(404);

  const getResponse = await page.request.get("/api/auth/admin/get-user", {
    headers,
    params: { id: target.id },
  });

  expect(getResponse.status()).toBe(404);

  const revokeResponse = await page.request.post(
    "/api/auth/admin/revoke-user-session",
    {
      headers,
      data: { sessionToken: targetSession.token },
    },
  );

  expect(revokeResponse.status()).toBe(404);

  const revokeAllResponse = await page.request.post(
    "/api/auth/admin/revoke-user-sessions",
    {
      headers,
      data: { userId: target.id },
    },
  );

  expect(revokeAllResponse.status()).toBe(404);

  expect(
    await database.select().from(session).where(eq(session.userId, target.id)),
  ).toEqual([targetSession]);

  const activeSession = await request.get("/api/auth/get-session");

  await expect(activeSession).toBeOK();

  expect(await activeSession.json()).toMatchObject({
    user: { id: target.id },
  });
});

test("blocks authentication endpoints outside the allowlist", async ({
  page,
  database,
  createAccount,
}) => {
  const account = await createAccount({ role: "user" });

  await signIn(page, account);

  const response = await page.request.post("/api/auth/update-user", {
    headers,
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
