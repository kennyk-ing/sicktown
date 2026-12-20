import { eq } from "drizzle-orm";
import { session, user } from "#/db/auth-schema";
import { auditLogs } from "#/db/schema";
import { authenticate, expect, signIn, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

test("changes an account role, revokes sessions and records the change", async ({
  page,
  requestFor,
  database,
  createAccountWithoutPassword,
}) => {
  const administrator = await createAccountWithoutPassword({ role: "admin" });

  const target = await createAccountWithoutPassword({
    role: "scorekeeper",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  // Establish an independent session for the account being promoted.
  const targetRequest = await requestFor(target);

  const activeSession = await targetRequest.get("/api/auth/get-session");

  await expect(activeSession).toBeOK();
  expect(await activeSession.json()).toMatchObject({
    user: { id: target.id, role: "scorekeeper" },
  });

  expect(
    await database.select().from(session).where(eq(session.userId, target.id)),
  ).toHaveLength(1);

  await authenticate(page, administrator);
  await page.goto("/players");
  await page.getByRole("link", { name: /John Smith/ }).click();

  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", {
    name: "Change role",
    exact: true,
  });

  await expect(main.getByText("Scorekeeper", { exact: true })).toBeVisible();

  await main.getByRole("button", { name: "Change role" }).click();

  const confirm = dialog.getByRole("button", { name: "Change role" });

  await expect(
    dialog.getByRole("radio", { name: "Scorekeeper", exact: true }),
  ).toBeChecked();

  await expect(confirm).toBeDisabled();

  await dialog
    .getByRole("radio", { name: "Tournament director", exact: true })
    .check();

  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(dialog).toBeHidden();

  await expect(
    main.getByText("Tournament director", { exact: true }),
  ).toBeVisible();

  const [updatedAccount] = await database
    .select()
    .from(user)
    .where(eq(user.id, target.id));

  expect(updatedAccount.role).toBe("tournamentDirector");

  // The old session must no longer authenticate the promoted user.
  const response = await targetRequest.get("/api/auth/get-session");

  await expect(response).toBeOK();
  expect(await response.json()).toBeNull();

  expect(
    await database.select().from(session).where(eq(session.userId, target.id)),
  ).toHaveLength(0);

  const entries = await database.select().from(auditLogs);

  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    actorId: administrator.id,
    targetId: target.id,
    action: "roleChanged",
    previousValue: { role: "scorekeeper" },
    newValue: { role: "tournamentDirector" },
    reason: null,
  });
});

for (const { role, currentLabel, newLabel, warning } of [
  {
    role: "user",
    currentLabel: "User",
    newLabel: "Administrator",
    warning: "This user will gain full administrative access",
  },
  {
    role: "admin",
    currentLabel: "Administrator",
    newLabel: "User",
    warning: "This user will lose administrative access",
  },
] as const) {
  test(`warns before changing role from ${currentLabel} to ${newLabel}`, async ({
    page,
    database,
    createAccountWithoutPassword,
  }) => {
    const administrator = await createAccountWithoutPassword({ role: "admin" });

    const target = await createAccountWithoutPassword({
      role,
      linkedPlayer: {
        firstName: "John",
        lastName: "Smith",
      },
    });

    await authenticate(page, administrator);
    await page.goto("/players");
    await page.getByRole("link", { name: /John Smith/ }).click();

    const main = page.getByRole("main");
    const dialog = page.getByRole("dialog", {
      name: "Change role",
      exact: true,
    });

    const openDialog = main.getByRole("button", { name: "Change role" });

    await openDialog.click();

    await expect(dialog.getByText(warning)).toHaveCount(0);

    await dialog.getByRole("radio", { name: newLabel, exact: true }).check();

    await expect(dialog.getByText(warning)).toBeVisible();

    await dialog.getByRole("button", { name: "Cancel" }).click();

    await expect(dialog).toBeHidden();

    const [account] = await database
      .select()
      .from(user)
      .where(eq(user.id, target.id));

    expect(account.role).toBe(role);
    expect(await database.select().from(auditLogs)).toHaveLength(0);

    // Reopening must discard the previously canceled selection.
    await openDialog.click();

    await expect(
      dialog.getByRole("radio", { name: currentLabel, exact: true }),
    ).toBeChecked();

    await expect(
      dialog.getByRole("button", { name: "Change role" }),
    ).toBeDisabled();

    await expect(dialog.getByText(warning)).toHaveCount(0);
  });
}

test("allows an administrator to demote themselves and signs them out", async ({
  page,
  database,
  createAccount,
  createAccountWithoutPassword,
}) => {
  // Another active administrator must remain after the demotion.
  await createAccountWithoutPassword({ role: "admin" });

  const administrator = await createAccount({
    role: "admin",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  await authenticate(page, administrator);
  await page.goto("/players");
  await page.getByRole("link", { name: /John Smith/ }).click();

  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", {
    name: "Change role",
    exact: true,
  });

  await main.getByRole("button", { name: "Change role" }).click();

  await dialog.getByRole("radio", { name: "User", exact: true }).check();

  await expect(
    dialog.getByText(
      "You will lose administrative access and be signed out immediately.",
    ),
  ).toBeVisible();

  await dialog.getByRole("button", { name: "Change role" }).click();

  // Losing administrative privileges revokes the current session.
  // The authenticated route guard should redirect to the login page.
  await expect(page).toHaveURL(/\/login$/);

  const [account] = await database
    .select()
    .from(user)
    .where(eq(user.id, administrator.id));

  expect(account.role).toBe("user");

  expect(
    await database
      .select()
      .from(session)
      .where(eq(session.userId, administrator.id)),
  ).toHaveLength(0);

  const entries = await database.select().from(auditLogs);

  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    actorId: administrator.id,
    targetId: administrator.id,
    action: "roleChanged",
    previousValue: { role: "admin" },
    newValue: { role: "user" },
    reason: null,
  });

  // The demoted administrator must still be able to sign in
  // with their existing credentials and ordinary permissions.
  await signIn(page, administrator);
  await page.goto("/players");
  await page.getByRole("link", { name: /John Smith/ }).click();

  await expect(
    page.getByRole("heading", { name: "User account", exact: true }),
  ).toHaveCount(0);

  await expect(page.getByRole("button", { name: "Change role" })).toHaveCount(
    0,
  );
});

test("prevents the last active administrator from demoting themselves", async ({
  page,
  database,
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

  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", {
    name: "Change role",
    exact: true,
  });

  await main.getByRole("button", { name: "Change role" }).click();

  await dialog.getByRole("radio", { name: "User", exact: true }).check();

  await dialog.getByRole("button", { name: "Change role" }).click();

  await expect(dialog.getByRole("alert")).toHaveText(
    "Assign another administrator before removing the last active administrator.",
  );

  const [account] = await database
    .select()
    .from(user)
    .where(eq(user.id, administrator.id));

  expect(account.role).toBe("admin");
  expect(await database.select().from(auditLogs)).toHaveLength(0);

  // Reload to verify the existing session still authenticates
  // the administrator and retains administrative permissions.
  await page.reload();

  await expect(main.getByText("Administrator", { exact: true })).toBeVisible();

  await expect(main.getByRole("button", { name: "Change role" })).toBeEnabled();
});

test("rejects a role change when the account role has changed", async ({
  page,
  database,
  createAccountWithoutPassword,
}) => {
  const administrator = await createAccountWithoutPassword({ role: "admin" });

  const target = await createAccountWithoutPassword({
    role: "scorekeeper",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  await authenticate(page, administrator);
  await page.goto("/players");
  await page.getByRole("link", { name: /John Smith/ }).click();

  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", {
    name: "Change role",
    exact: true,
  });

  await main.getByRole("button", { name: "Change role" }).click();

  await expect(
    dialog.getByRole("radio", { name: "Scorekeeper", exact: true }),
  ).toBeChecked();

  await dialog
    .getByRole("radio", { name: "Tournament director", exact: true })
    .check();

  // Simulate another administrator promoting the account
  // while the original administrator's dialog is still open.
  await database
    .update(user)
    .set({ role: "admin" })
    .where(eq(user.id, target.id));

  await dialog.getByRole("button", { name: "Change role" }).click();

  await expect(dialog).toBeHidden();

  await expect(
    page.getByText("Role change canceled", { exact: true }),
  ).toBeVisible();

  // The player detail page should refresh to show the actual role.
  await expect(main.getByText("Administrator", { exact: true })).toBeVisible();

  const [account] = await database
    .select()
    .from(user)
    .where(eq(user.id, target.id));

  expect(account.role).toBe("admin");

  // The intervening database update bypassed the audit writer.
  // The rejected application request must not create an entry.
  expect(await database.select().from(auditLogs)).toHaveLength(0);

  // Reopening the dialog must use the newly loaded role.
  await main.getByRole("button", { name: "Change role" }).click();

  await expect(
    dialog.getByRole("radio", { name: "Administrator", exact: true }),
  ).toBeChecked();

  await expect(
    dialog.getByRole("button", { name: "Change role" }),
  ).toBeDisabled();
});

for (const role of ["user", "scorekeeper", "tournamentDirector"] as const) {
  test(`enforces role management permissions for ${role}`, async ({
    page,
    request,
    requestFor,
    database,
    createAccountWithoutPassword,
  }) => {
    const administrator = await createAccountWithoutPassword({ role: "admin" });
    const viewer = await createAccountWithoutPassword({ role });

    const target = await createAccountWithoutPassword({
      role: "user",
      linkedPlayer: {
        firstName: "John",
        lastName: "Smith",
      },
    });

    await authenticate(page, administrator);
    await page.goto("/players");
    await page.getByRole("link", { name: /John Smith/ }).click();

    const main = page.getByRole("main");
    const dialog = page.getByRole("dialog", {
      name: "Change role",
      exact: true,
    });

    await main.getByRole("button", { name: "Change role" }).click();

    await dialog
      .getByRole("radio", { name: "Administrator", exact: true })
      .check();

    // Capture a legitimate request to grant administrative privileges.
    const mutation = waitForServerFunction(
      page,
      "POST",
      (request) => request.postData()?.includes("newRole") === true,
    );

    await dialog.getByRole("button", { name: "Change role" }).click();

    const response = await mutation;

    expect(response.ok()).toBe(true);
    await expect(dialog).toBeHidden();

    await expect(
      main.getByText("Administrator", { exact: true }),
    ).toBeVisible();

    const original = response.request();

    // Restore the original role so stale-page protection cannot
    // accidentally prevent an otherwise unauthorized promotion.
    await database
      .update(user)
      .set({ role: "user" })
      .where(eq(user.id, target.id));

    const auditBefore = await database.select().from(auditLogs);

    expect(auditBefore).toHaveLength(1);

    // Anonymous access.
    const anonymous = await replayServerFunction(request, original);

    expect(anonymous.status()).toBe(401);

    // Authenticated access without role management permission.
    const viewerRequest = await requestFor(viewer);

    const forbidden = await replayServerFunction(viewerRequest, original);

    expect(forbidden.status()).toBe(403);

    const [account] = await database
      .select()
      .from(user)
      .where(eq(user.id, target.id));

    expect(account.role).toBe("user");
    expect(await database.select().from(auditLogs)).toEqual(auditBefore);
  });
}
