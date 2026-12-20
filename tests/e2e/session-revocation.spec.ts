import { eq } from "drizzle-orm";
import { session, user } from "#/db/auth-schema";
import { loadTestEnv } from "../load-env";
import { expect, signIn, signInRequest, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

for (const targetRole of ["user", "admin"] as const) {
  test(`allows an administrator to revoke all sessions for another ${targetRole} without suspending the account`, async ({
    page,
    browser,
    database,
    createAccount,
  }) => {
    const administrator = await createAccount({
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

    const baseURL = loadTestEnv().BETTER_AUTH_URL;

    const firstContext = await browser.newContext({ baseURL });
    const secondContext = await browser.newContext({ baseURL });

    try {
      const contexts = [firstContext, secondContext];

      // Establish two independent authenticated sessions.
      for (const context of contexts) {
        await signInRequest(context.request, target);
      }

      expect(
        await database
          .select()
          .from(session)
          .where(eq(session.userId, target.id)),
      ).toHaveLength(2);

      await signIn(page, administrator);
      await page.goto("/players");

      await page.getByRole("link", { name: /John Smith/ }).click();

      const main = page.getByRole("main");
      const dialog = page.getByRole("alertdialog");

      // Canceling must preserve existing sessions.
      await main.getByRole("button", { name: "Revoke sessions" }).click();

      await dialog.getByRole("button", { name: "Cancel" }).click();

      await expect(dialog).toBeHidden();

      expect(
        await database
          .select()
          .from(session)
          .where(eq(session.userId, target.id)),
      ).toHaveLength(2);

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
      for (const context of contexts) {
        const response = await context.request.get("/api/auth/get-session");

        await expect(response).toBeOK();
        expect(await response.json()).toBeNull();
      }

      // The account must remain enabled.
      const [account] = await database
        .select()
        .from(user)
        .where(eq(user.id, target.id));

      expect(account.banned).toBe(false);

      // The user must be able to sign in again immediately.
      await signInRequest(firstContext.request, target);

      const response = await firstContext.request.get("/api/auth/get-session");

      await expect(response).toBeOK();

      expect(await response.json()).toMatchObject({
        user: { id: target.id },
      });
    } finally {
      await firstContext.close();
      await secondContext.close();
    }
  });
}

test("enforces session revocation permissions on the server", async ({
  page,
  request,
  browser,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({
    role: "admin",
    linkedPlayer: {
      firstName: "League",
      lastName: "Administrator",
    },
  });

  const viewer = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Jane",
      lastName: "Smith",
    },
  });

  const target = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const targetContext = await browser.newContext({
    baseURL: loadTestEnv().BETTER_AUTH_URL,
  });

  try {
    await signIn(page, administrator);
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
    await signInRequest(targetContext.request, target);

    const before = await database
      .select()
      .from(session)
      .where(eq(session.userId, target.id));

    expect(before).toHaveLength(1);

    // Anonymous access.
    const anonymous = await replayServerFunction(request, original);

    expect(anonymous.status()).toBe(401);

    // Ordinary user access.
    await signInRequest(request, viewer);

    const forbidden = await replayServerFunction(request, original);

    expect(forbidden.status()).toBe(403);

    // Promote the target so they have permission to manage accounts.
    await database
      .update(user)
      .set({ role: "admin" })
      .where(eq(user.id, target.id));

    // Replay the request as the target. Administrators cannot
    // revoke their own sessions through administrative controls.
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
