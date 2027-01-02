import { eq } from "drizzle-orm";
import { session } from "#/db/auth-schema";
import { auditLogs, players } from "#/db/schema";
import {
  authenticate,
  authenticateContext,
  expect,
  getWorkerBaseURL,
  openLinkedPlayer,
  signInRequest,
  test,
} from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

test("bans and reinstates a player without restoring revoked sessions", async ({
  page,
  browser,
  database,
  createAccountWithPassword,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const target = await createAccountWithPassword({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const baseURL = getWorkerBaseURL();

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
    const playerId = await openLinkedPlayer(page, target);

    const main = page.getByRole("main");
    const dialog = page.getByRole("alertdialog");

    // Canceling must not change account state.
    await main.getByRole("button", { name: "Ban player" }).click();

    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Cancel" }).click();

    await expect(dialog).toBeHidden();
    await expect(
      main.getByRole("button", { name: "Ban player" }),
    ).toBeFocused();

    await expect(page.getByText("Enabled", { exact: true })).toBeVisible();

    expect(
      await database
        .select()
        .from(session)
        .where(eq(session.userId, target.id)),
    ).toHaveLength(2);

    // Ban the player.
    await main.getByRole("button", { name: "Ban player" }).click();

    const reason = dialog.getByLabel("Reason for ban");
    const confirm = dialog.getByRole("button", { name: "Ban player" });

    // Whitespace satisfies the browser's required attribute,
    // but must fail our application validation.
    await reason.fill("   ");
    await confirm.click();

    await expect(dialog.getByRole("alert")).toHaveText("A reason is required");

    await reason.fill("League decision");
    await confirm.click();

    await expect(dialog).toBeHidden();
    await expect(
      main.getByRole("button", { name: "Reinstate player" }),
    ).toBeFocused();

    await expect(main.getByText(/Banned since/)).toBeVisible();
    await expect(
      main.getByText("Sign-in blocked", { exact: true }),
    ).toBeVisible();
    await expect(
      main.getByRole("button", { name: "Revoke sessions" }),
    ).toHaveCount(0);
    const banEntries = await database.select().from(auditLogs);

    expect(banEntries).toHaveLength(1);
    expect(banEntries[0]).toMatchObject({
      actorId: administrator.id,
      targetPlayerId: playerId,
      action: "playerBanned",
      reason: "League decision",
    });

    // The ban must revoke every existing session.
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

    // Valid credentials must not grant access during a ban.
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
      message: "Unable to sign in.",
    });

    expect(
      await database
        .select()
        .from(session)
        .where(eq(session.userId, target.id)),
    ).toHaveLength(0);

    // Reinstate the player.
    await main.getByRole("button", { name: "Reinstate player" }).click();

    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Reason for reinstatement").fill("Appeal accepted");

    await dialog.getByRole("button", { name: "Reinstate player" }).click();

    await expect(dialog).toBeHidden();
    await expect(
      main.getByRole("button", { name: "Ban player" }),
    ).toBeFocused();

    await expect(page.getByText("Enabled", { exact: true })).toBeVisible();

    await expect(main.getByText("No current ban")).toBeVisible();

    const entries = await database.select().from(auditLogs);

    expect(entries).toHaveLength(2);
    expect(entries).toEqual(
      expect.arrayContaining([
        banEntries[0],
        expect.objectContaining({
          actorId: administrator.id,
          targetPlayerId: playerId,
          action: "playerReinstated",
          reason: "Appeal accepted",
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
      bannedAt: null,
    });
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
});

for (const ban of [true, false]) {
  const action = ban ? "Ban player" : "Reinstate player";

  test(`enforces administrator permissions for ${action.toLowerCase()}`, async ({
    page,
    request,
    requestFor,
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
      role: "admin",
      linkedPlayer: {
        firstName: "John",
        lastName: "Smith",
      },
    });

    // Establish the player state needed for the requested action.
    await database
      .update(players)
      .set({ bannedAt: ban ? null : new Date() })
      .where(eq(players.userId, target.id));

    await authenticate(page, administrator);
    const playerId = await openLinkedPlayer(page, target);

    await page.getByRole("button", { name: action }).click();

    await page
      .getByRole("alertdialog")
      .getByLabel(/Reason for/)
      .fill("League decision");

    const mutation = waitForServerFunction(
      page,
      "POST",
      (request) => request.postData()?.includes(playerId) === true,
    );

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: action })
      .click();

    const response = await mutation;

    expect(response.ok()).toBe(true);

    await expect(
      page.getByText(ban ? /Banned since/ : "No current ban"),
    ).toBeVisible();

    // Replay the successful request to simulate an administrator
    // submitting an action from an outdated player detail page.
    const [playerAfter] = await database
      .select()
      .from(players)
      .where(eq(players.userId, target.id));

    const auditAfter = await database.select().from(auditLogs);

    expect(auditAfter).toHaveLength(1);

    const duplicate = await replayServerFunction(
      page.request,
      response.request(),
    );

    expect(duplicate.ok()).toBe(true);
    expect(await duplicate.text()).toContain("status-changed");

    expect(
      await database
        .select()
        .from(players)
        .where(eq(players.userId, target.id)),
    ).toEqual([playerAfter]);

    expect(await database.select().from(auditLogs)).toEqual(auditAfter);

    // Restore the initial state so rejected mutations would
    // otherwise produce an observable database change.
    await database
      .update(players)
      .set({ bannedAt: ban ? null : new Date(), banVersion: 1 })
      .where(eq(players.userId, target.id));

    const original = response.request();

    // Only the administrator's successful action should be recorded.
    const auditBefore = await database.select().from(auditLogs);

    expect(auditBefore).toHaveLength(1);

    const [before] = await database
      .select()
      .from(players)
      .where(eq(players.userId, target.id));

    // Anonymous access.
    const anonymous = await replayServerFunction(request, original);

    expect(anonymous.status()).toBe(401);

    expect(
      await database
        .select()
        .from(players)
        .where(eq(players.userId, target.id)),
    ).toEqual([before]);

    expect(await database.select().from(auditLogs)).toEqual(auditBefore);

    // Ordinary user access.
    const viewerRequest = await requestFor(viewer);

    const forbidden = await replayServerFunction(viewerRequest, original);

    expect(forbidden.status()).toBe(403);

    expect(
      await database
        .select()
        .from(players)
        .where(eq(players.userId, target.id)),
    ).toEqual([before]);

    expect(await database.select().from(auditLogs)).toEqual(auditBefore);

    if (ban) {
      // Replay the ban request as the target administrator.
      // Another active administrator exists, so the last administrator
      // safeguard cannot mask a failure of the self-ban policy.
      const targetRequest = await requestFor(target);

      const selfBan = await replayServerFunction(targetRequest, original);

      expect(selfBan.ok()).toBe(true);
      expect(await selfBan.text()).toContain("protected-player");

      expect(
        await database
          .select()
          .from(players)
          .where(eq(players.userId, target.id)),
      ).toEqual([before]);

      expect(await database.select().from(auditLogs)).toEqual(auditBefore);

      // The rejected ban must leave the administrator signed in.
      const currentSession = await targetRequest.get("/api/auth/get-session");

      await expect(currentSession).toBeOK();
      expect(await currentSession.json()).toMatchObject({
        user: { id: target.id },
      });
    }
  });
}

test("prevents administrators from banning themselves", async ({
  page,
  createAccount,
}) => {
  const administrator = await createAccount({
    role: "admin",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  await authenticate(page, administrator);
  await openLinkedPlayer(page, administrator);

  await expect(
    page.getByRole("heading", { name: "User account", exact: true }),
  ).toBeVisible();

  await expect(page.getByRole("button", { name: "Ban player" })).toHaveCount(0);
});

test("bans and reinstates a player without an account", async ({
  page,
  createAccount,
  seedPlayers,
}) => {
  await seedPlayers([{ firstName: "Jordan", lastName: "Lane" }]);
  await authenticate(page, await createAccount({ role: "admin" }));
  await page.goto("/players");
  await page.getByRole("link", { name: /Jordan Lane/ }).click();
  const main = page.getByRole("main");
  const dialog = page.getByRole("alertdialog");
  await expect(
    main.getByText("This player does not have a user account."),
  ).toBeVisible();

  for (const action of ["Ban player", "Reinstate player"]) {
    await main.getByRole("button", { name: action }).click();
    await expect(dialog.getByText(/Jordan Lane/)).toBeVisible();
    await dialog
      .getByLabel(/Reason for/)
      .fill(action === "Ban player" ? "League decision" : "Appeal accepted");
    await dialog.getByRole("button", { name: action }).click();
    await expect(dialog).toBeHidden();
  }

  await expect(main.getByText("No current ban")).toBeVisible();
  await main.getByText("Ban history (2)", { exact: true }).click();
  await expect(
    main.getByText("Appeal accepted", { exact: true }),
  ).toBeVisible();
  await expect(
    main.getByText("League decision", { exact: true }),
  ).toBeVisible();
});

test("refreshes a stale ban dialog and returns focus to the current action", async ({
  page,
  database,
  createAccount,
}) => {
  const admin = await createAccount({ role: "admin" });
  const target = await createAccount({
    role: "user",
    linkedPlayer: { firstName: "Jordan", lastName: "Lane" },
  });

  await authenticate(page, admin);
  const id = await openLinkedPlayer(page, target);
  const main = page.getByRole("main");
  const dialog = page.getByRole("alertdialog");

  await main.getByRole("button", { name: "Ban player" }).click();
  await dialog.getByLabel("Reason for ban").fill("Outdated decision");

  // Simulate another administrator completing the ban while this dialog is open.
  await database
    .update(players)
    .set({ bannedAt: new Date(), banVersion: 2 })
    .where(eq(players.id, id));

  await dialog.getByRole("button", { name: "Ban player" }).click();

  await expect(dialog).toBeHidden();
  await expect(
    page
      .getByText("Ban status changed. Review the latest player details.")
      .first(),
  ).toBeVisible();
  await expect(
    main.getByRole("button", { name: "Reinstate player" }),
  ).toBeFocused();
  await expect(main.getByText(/Banned since/)).toBeVisible();

  expect(await database.select().from(auditLogs)).toHaveLength(0);
});
