import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { session, user } from "#/db/auth-schema";
import { auditLogs, players } from "#/db/schema";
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

test("suspends and reinstates an account without restoring revoked sessions", async ({
  page,
  browser,
  database,
  createAccount,
  createAccountWithoutPassword,
}) => {
  const administrator = await createAccountWithoutPassword({ role: "admin" });

  const target = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const baseURL = loadTestEnv().BETTER_AUTH_URL;

  const firstContext = await browser.newContext({ baseURL });
  const secondContext = await browser.newContext({ baseURL });

  try {
    await authenticateContext(firstContext, target);
    await authenticateContext(secondContext, target);

    const contexts = [firstContext, secondContext];

    // Establish two independent authenticated sessions.
    for (const context of contexts) {
      const response = await context.request.get("/api/auth/get-session");

      await expect(response).toBeOK();

      expect(await response.json()).toMatchObject({
        user: { id: target.id },
      });
    }

    const originalCookies = await Promise.all(
      contexts.map((context) => context.cookies()),
    );

    expect(
      await database
        .select()
        .from(session)
        .where(eq(session.userId, target.id)),
    ).toHaveLength(2);

    await authenticate(page, administrator);
    await page.goto("/players");

    await page.getByRole("link", { name: /John Smith/ }).click();

    const main = page.getByRole("main");
    const dialog = page.getByRole("alertdialog");

    // Canceling must not change account state.
    await main.getByRole("button", { name: "Suspend account" }).click();

    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Cancel" }).click();

    await expect(dialog).toBeHidden();

    await expect(page.getByText("Enabled", { exact: true })).toBeVisible();

    expect(
      await database
        .select()
        .from(session)
        .where(eq(session.userId, target.id)),
    ).toHaveLength(2);

    // Suspend the account.
    await main.getByRole("button", { name: "Suspend account" }).click();

    const reason = dialog.getByLabel("Reason for suspension");
    const confirm = dialog.getByRole("button", { name: "Suspend account" });

    // Whitespace satisfies the browser's required attribute,
    // but must fail our application validation.
    await reason.fill("   ");
    await confirm.click();

    await expect(dialog.getByRole("alert")).toHaveText("A reason is required");

    await reason.fill("Compromised account");
    await confirm.click();

    await expect(dialog).toBeHidden();

    await expect(page.getByText("Suspended", { exact: true })).toBeVisible();

    await expect(page.getByText("Active", { exact: true })).toBeVisible();

    const [suspendedAccount] = await database
      .select()
      .from(user)
      .where(eq(user.id, target.id));

    expect(suspendedAccount).toMatchObject({
      banned: true,
      banReason: "Compromised account",
      banExpires: null,
    });

    const suspensionEntries = await database.select().from(auditLogs);

    expect(suspensionEntries).toHaveLength(1);
    expect(suspensionEntries[0]).toMatchObject({
      actorId: administrator.id,
      targetId: target.id,
      action: "accountSuspended",
      reason: "Compromised account",
    });

    // Suspension must revoke every existing session.
    expect(
      await database
        .select()
        .from(session)
        .where(eq(session.userId, target.id)),
    ).toHaveLength(0);

    for (const context of contexts) {
      const response = await context.request.get("/api/auth/get-session");

      await expect(response).toBeOK();
      expect(await response.json()).toBeNull();
    }

    // Valid credentials must not grant access while suspended.
    const blockedLogin = await firstContext.request.post(
      "/api/auth/sign-in/email",
      {
        headers: { origin: baseURL },
        data: {
          email: target.email,
          password: target.password,
        },
      },
    );

    expect(blockedLogin.status()).toBe(403);
    expect(await blockedLogin.json()).toMatchObject({
      code: "BANNED_USER",
    });

    expect(
      await database
        .select()
        .from(session)
        .where(eq(session.userId, target.id)),
    ).toHaveLength(0);

    // Reinstate the account.
    await main.getByRole("button", { name: "Reinstate account" }).click();

    await expect(dialog).toBeVisible();

    await expect(dialog.getByLabel("Reason for suspension")).toHaveCount(0);

    await dialog.getByRole("button", { name: "Reinstate account" }).click();

    await expect(dialog).toBeHidden();

    await expect(page.getByText("Enabled", { exact: true })).toBeVisible();

    const [reinstatedAccount] = await database
      .select()
      .from(user)
      .where(eq(user.id, target.id));

    expect(reinstatedAccount).toMatchObject({
      banned: false,
      banReason: null,
      banExpires: null,
    });

    const entries = await database.select().from(auditLogs);

    expect(entries).toHaveLength(2);
    expect(entries).toEqual(
      expect.arrayContaining([
        suspensionEntries[0],
        expect.objectContaining({
          actorId: administrator.id,
          targetId: target.id,
          action: "accountRestored",
          reason: null,
        }),
      ]),
    );

    // Reinstatement must not restore previously revoked sessions.
    for (const [index, context] of contexts.entries()) {
      await context.clearCookies();
      await context.addCookies(originalCookies[index]);

      const response = await context.request.get("/api/auth/get-session");

      await expect(response).toBeOK();
      expect(await response.json()).toBeNull();
    }

    await signInRequest(firstContext.request, target);

    const restoredSession = await firstContext.request.get(
      "/api/auth/get-session",
    );

    await expect(restoredSession).toBeOK();

    expect(await restoredSession.json()).toMatchObject({
      user: { id: target.id },
    });

    const [player] = await database
      .select()
      .from(players)
      .where(eq(players.userId, target.id));

    expect(player).toMatchObject({
      firstName: "John",
      lastName: "Smith",
      isActive: true,
    });
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
});

for (const suspended of [true, false]) {
  const action = suspended ? "Suspend account" : "Reinstate account";

  test(`enforces administrator permissions for ${action.toLowerCase()}`, async ({
    page,
    request,
    requestFor,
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

    const [player] = await database
      .select()
      .from(players)
      .where(eq(players.userId, target.id));

    assert(player);

    // Establish the account state needed for the requested action.
    await database
      .update(user)
      .set({ banned: !suspended })
      .where(eq(user.id, target.id));

    await authenticate(page, administrator);
    await page.goto("/players");

    await page.getByRole("link", { name: /John Smith/ }).click();

    await page.getByRole("button", { name: action }).click();

    if (suspended) {
      await page
        .getByRole("alertdialog")
        .getByLabel("Reason for suspension")
        .fill("Compromised account");
    }

    const mutation = waitForServerFunction(
      page,
      "POST",
      (request) => request.postData()?.includes(player.id) === true,
    );

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: action })
      .click();

    const response = await mutation;

    expect(response.ok()).toBe(true);

    await expect(
      page.getByText(suspended ? "Suspended" : "Enabled", {
        exact: true,
      }),
    ).toBeVisible();

    // Replay the successful request to simulate an administrator
    // submitting an action from an outdated player detail page.
    const [accountAfter] = await database
      .select()
      .from(user)
      .where(eq(user.id, target.id));

    const auditAfter = await database.select().from(auditLogs);

    expect(auditAfter).toHaveLength(1);

    const duplicate = await replayServerFunction(
      page.request,
      response.request(),
    );

    expect(duplicate.ok()).toBe(true);
    expect(await duplicate.text()).toContain("status-changed");

    expect(
      await database.select().from(user).where(eq(user.id, target.id)),
    ).toEqual([accountAfter]);

    expect(await database.select().from(auditLogs)).toEqual(auditAfter);

    // Restore the initial state so rejected mutations would
    // otherwise produce an observable database change.
    await database
      .update(user)
      .set({ banned: !suspended })
      .where(eq(user.id, target.id));

    const original = response.request();

    // Only the administrator's successful action should be recorded.
    const auditBefore = await database.select().from(auditLogs);

    expect(auditBefore).toHaveLength(1);

    const [before] = await database
      .select()
      .from(user)
      .where(eq(user.id, target.id));

    // Anonymous access.
    const anonymous = await replayServerFunction(request, original);

    expect(anonymous.status()).toBe(401);

    expect(
      await database.select().from(user).where(eq(user.id, target.id)),
    ).toEqual([before]);

    expect(await database.select().from(auditLogs)).toEqual(auditBefore);

    // Ordinary user access.
    const viewerRequest = await requestFor(viewer);

    const forbidden = await replayServerFunction(viewerRequest, original);

    expect(forbidden.status()).toBe(403);

    expect(
      await database.select().from(user).where(eq(user.id, target.id)),
    ).toEqual([before]);

    expect(await database.select().from(auditLogs)).toEqual(auditBefore);

    if (suspended) {
      // Replay the suspension request as the target administrator.
      // Another active administrator exists, so the last administrator
      // safeguard cannot mask a failure of the self-suspension policy.
      const targetRequest = await requestFor(target);

      const selfSuspension = await replayServerFunction(
        targetRequest,
        original,
      );

      expect(selfSuspension.ok()).toBe(true);
      expect(await selfSuspension.text()).toContain("protected-account");

      expect(
        await database.select().from(user).where(eq(user.id, target.id)),
      ).toEqual([before]);

      expect(await database.select().from(auditLogs)).toEqual(auditBefore);

      // The rejected suspension must leave the administrator signed in.
      const currentSession = await targetRequest.get("/api/auth/get-session");

      await expect(currentSession).toBeOK();
      expect(await currentSession.json()).toMatchObject({
        user: { id: target.id },
      });
    }
  });
}

test("prevents administrators from suspending themselves", async ({
  page,
  createAccountWithoutPassword,
}) => {
  const administrator = await createAccountWithoutPassword({
    role: "admin",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  await authenticate(page, administrator);
  await page.goto("/players");

  await page.getByRole("link", { name: /John Smith/ }).click();

  await expect(
    page.getByRole("heading", { name: "User account", exact: true }),
  ).toBeVisible();

  await expect(
    page.getByRole("button", { name: "Suspend account" }),
  ).toHaveCount(0);
});
