import { eq } from "drizzle-orm";
import { session, user } from "#/db/auth-schema";
import { loadTestEnv } from "../load-env";
import {
  authenticate,
  authenticateContext,
  expect,
  signInRequest,
  test,
} from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

for (const targetRole of ["user", "admin"] as const) {
  test(`allows an administrator to revoke all sessions for another ${targetRole} without suspending the account`, async ({
    page,
    database,
    createAccount,
    createAccountWithoutPassword,
    requestFor,
  }) => {
    const administrator = await createAccountWithoutPassword({
      role: "admin",
      linkedPlayer: {
        firstName: "Jane",
        lastName: "Smith",
      },
    });

    const target = await createAccount({
      role: targetRole,
      linkedPlayer: {
        firstName: "John",
        lastName: "Smith",
      },
    });

    const firstRequest = await requestFor(target);
    const secondRequest = await requestFor(target);
    const requests = [firstRequest, secondRequest];

    // Both independent sessions must authenticate before revocation.
    const sessionIds = [];

    for (const request of requests) {
      const response = await request.get("/api/auth/get-session");

      await expect(response).toBeOK();

      const active = await response.json();

      expect(active).toMatchObject({
        user: { id: target.id },
        session: { id: expect.any(String) },
      });

      sessionIds.push(active.session.id);
    }

    expect(sessionIds[0]).not.toBe(sessionIds[1]);

    const originalSessions = await database
      .select({ id: session.id })
      .from(session)
      .where(eq(session.userId, target.id))
      .orderBy(session.id);

    expect(originalSessions).toHaveLength(2);

    await authenticate(page, administrator);
    await page.goto("/players");

    await page.getByRole("link", { name: /John Smith/ }).click();

    const main = page.getByRole("main");
    const dialog = page.getByRole("alertdialog");

    // Canceling must preserve the original sessions.
    await main.getByRole("button", { name: "Revoke sessions" }).click();

    await dialog.getByRole("button", { name: "Cancel" }).click();

    await expect(dialog).toBeHidden();

    expect(
      await database
        .select({ id: session.id })
        .from(session)
        .where(eq(session.userId, target.id))
        .orderBy(session.id),
    ).toEqual(originalSessions);

    // Revoke all sessions.
    await main.getByRole("button", { name: "Revoke sessions" }).click();

    await dialog.getByRole("button", { name: "Revoke sessions" }).click();

    await expect(dialog).toBeHidden();

    await expect(
      page.getByText("All sessions revoked", { exact: true }),
    ).toBeVisible();

    expect(
      await database
        .select()
        .from(session)
        .where(eq(session.userId, target.id)),
    ).toHaveLength(0);

    // Existing session cookies must no longer authenticate.
    for (const request of requests) {
      const response = await request.get("/api/auth/get-session");

      await expect(response).toBeOK();
      expect(await response.json()).toBeNull();
    }

    // Revocation must leave the acting administrator signed in.
    const administratorSession = await page.request.get(
      "/api/auth/get-session",
    );

    await expect(administratorSession).toBeOK();

    expect(await administratorSession.json()).toMatchObject({
      user: { id: administrator.id },
    });

    // The account must remain enabled.
    const [account] = await database
      .select()
      .from(user)
      .where(eq(user.id, target.id));

    expect(account.banned).toBe(false);

    // Existing credentials must still allow a fresh sign-in.
    await signInRequest(firstRequest, target);

    const response = await firstRequest.get("/api/auth/get-session");

    await expect(response).toBeOK();

    const restored = await response.json();

    expect(restored).toMatchObject({
      user: { id: target.id },
      session: { id: expect.any(String) },
    });

    expect(sessionIds).not.toContain(restored.session.id);
  });
}

test("enforces session revocation permissions on the server", async ({
  page,
  request,
  requestFor,
  browser,
  database,
  createAccountWithoutPassword,
}) => {
  const administrator = await createAccountWithoutPassword({
    role: "admin",
    linkedPlayer: {
      firstName: "League",
      lastName: "Administrator",
    },
  });

  const viewer = await createAccountWithoutPassword({
    role: "user",
    linkedPlayer: {
      firstName: "Jane",
      lastName: "Smith",
    },
  });

  const target = await createAccountWithoutPassword({
    role: "admin",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const targetContext = await browser.newContext({
    baseURL: loadTestEnv().BETTER_AUTH_URL,
  });

  try {
    await authenticate(page, administrator);
    await page.goto("/players");

    await page.getByRole("link", { name: /John Smith/ }).click();

    const main = page.getByRole("main");
    const dialog = page.getByRole("alertdialog");

    await main.getByRole("button", { name: "Revoke sessions" }).click();

    // Capture an authorized revocation request.
    const mutation = waitForServerFunction(page, "POST", () => true);

    await dialog.getByRole("button", { name: "Revoke sessions" }).click();

    const response = await mutation;

    expect(response.ok()).toBe(true);

    await expect(dialog).toBeHidden();

    const original = response.request();

    // Establish a session that rejected requests must preserve.
    await authenticateContext(targetContext, target);

    const before = await database
      .select()
      .from(session)
      .where(eq(session.userId, target.id));

    expect(before).toHaveLength(1);

    // Anonymous access.
    const anonymous = await replayServerFunction(request, original);

    expect(anonymous.status()).toBe(401);

    // Ordinary user access.
    const viewerRequest = await requestFor(viewer);

    const forbidden = await replayServerFunction(viewerRequest, original);

    expect(forbidden.status()).toBe(403);

    // Administrators cannot revoke their own sessions through
    // administrative controls.
    const selfRevocation = await replayServerFunction(
      targetContext.request,
      original,
    );

    expect(selfRevocation.ok()).toBe(true);
    expect(await selfRevocation.text()).toContain("protected-account");

    // All rejected requests must preserve the original session.
    expect(
      await database
        .select()
        .from(session)
        .where(eq(session.userId, target.id)),
    ).toEqual(before);

    // Administrators must not see revocation controls on their own profile.
    const targetPage = await targetContext.newPage();

    await targetPage.goto(page.url());

    await expect(
      targetPage.getByRole("heading", { name: "User account", exact: true }),
    ).toBeVisible();

    await expect(
      targetPage.getByRole("button", { name: "Revoke sessions" }),
    ).toHaveCount(0);
  } finally {
    await targetContext.close();
  }
});
