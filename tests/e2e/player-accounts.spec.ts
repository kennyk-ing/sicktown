import { eq } from "drizzle-orm";
import { user } from "#/db/auth-schema";
import { players } from "#/db/schema";
import { expect, signIn, signInRequest, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

test("allows administrators to create a player account", async ({
  page,
  createAccount,
  seedPlayers,
}) => {
  const administrator = await createAccount({ role: "admin" });

  await seedPlayers([{ firstName: "John", lastName: "Smith" }]);

  await signIn(page, administrator);
  await page.goto("/players");

  await page.getByRole("link", { name: /John Smith/ }).click();

  await expect(
    page.getByText("This player does not have a user account."),
  ).toBeVisible();

  // Reject invalid email addresses.
  await page.getByLabel("Email address").fill("invalid-email");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByText("Enter a valid email address", { exact: true }),
  ).toBeVisible();

  // Create an account with a normalized email address.
  await page.getByLabel("Email address").fill("John@Example.test");

  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByText("john@example.test", { exact: true }),
  ).toBeVisible();

  await expect(
    page.getByRole("button", { name: "Create account" }),
  ).toHaveCount(0);

  // Account association persists across reloads.
  await page.reload();

  await expect(
    page.getByText("john@example.test", { exact: true }),
  ).toBeVisible();
});

test("does not expose account information to ordinary users", async ({
  page,
  createAccount,
}) => {
  const account = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const otherAccount = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Jane",
      lastName: "Smith",
    },
  });

  await signIn(page, account);
  await page.goto("/players");

  await page.getByRole("link", { name: /Jane Smith/ }).click();

  await expect(
    page.getByRole("heading", { name: "Jane Smith", exact: true }),
  ).toBeVisible();

  await expect(
    page.getByRole("heading", { name: "User account", exact: true }),
  ).toHaveCount(0);

  await expect(page.getByText(otherAccount.email, { exact: true })).toHaveCount(
    0,
  );

  await expect(
    page.getByRole("button", { name: "Create account" }),
  ).toHaveCount(0);
});

test("restricts account information to administrators", async ({
  page,
  request,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const viewer = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const target = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Jane",
      lastName: "Smith",
    },
  });

  await signIn(page, administrator);
  await page.goto("/players");

  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeEnabled();

  // Capture an authorized account lookup.
  const lookup = waitForServerFunction(
    page,
    "GET",
    async (_, response) =>
      response.ok() && (await response.text()).includes(target.email),
  );

  await page.getByRole("link", { name: /Jane Smith/ }).click();

  const original = (await lookup).request();

  await expect(page.getByText(target.email, { exact: true })).toBeVisible();

  // Anonymous access.
  const anonymous = await replayServerFunction(request, original);

  expect(anonymous.status()).toBe(401);
  expect(await anonymous.text()).not.toContain(target.email);

  // Authenticated access without administrator privileges.
  await signInRequest(request, viewer);

  const forbidden = await replayServerFunction(request, original);

  expect(forbidden.status()).toBe(403);
  expect(await forbidden.text()).not.toContain(target.email);
});

test("restricts account provisioning to administrators", async ({
  page,
  request,
  database,
  createAccount,
  seedPlayers,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const viewer = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Jane",
      lastName: "Smith",
    },
  });

  await seedPlayers([{ firstName: "John", lastName: "Smith" }]);

  await signIn(page, administrator);
  await page.goto("/players");

  await page.getByRole("link", { name: /John Smith/ }).click();

  const email = "john@example.test";

  await page.getByLabel("Email address").fill(email);

  // Capture a successful provisioning request.
  const provisioning = waitForServerFunction(
    page,
    "POST",
    (request) => request.postData()?.includes(email) === true,
  );

  await page.getByRole("button", { name: "Create account" }).click();

  const response = await provisioning;

  expect(response.ok()).toBe(true);

  await expect(page.getByText(email, { exact: true })).toBeVisible();

  const [created] = await database
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email));

  if (!created) {
    throw new Error("Expected provisioned account to exist");
  }

  // Restore the original state so business-rule failures cannot
  // conceal a missing authorization check.
  await database
    .update(players)
    .set({ userId: null })
    .where(eq(players.userId, created.id));

  await database.delete(user).where(eq(user.id, created.id));

  const original = response.request();

  const usersBefore = await database.select().from(user).orderBy(user.id);

  const playersBefore = await database
    .select()
    .from(players)
    .orderBy(players.id);

  // Anonymous access.
  const anonymous = await replayServerFunction(request, original);

  expect(anonymous.status()).toBe(401);

  // Authenticated access without administrator privileges.
  await signInRequest(request, viewer);

  const forbidden = await replayServerFunction(request, original);

  expect(forbidden.status()).toBe(403);

  expect(await database.select().from(user).orderBy(user.id)).toEqual(
    usersBefore,
  );

  expect(await database.select().from(players).orderBy(players.id)).toEqual(
    playersBefore,
  );
});

test("creates a player and account together", async ({
  page,
  createAccount,
  database,
}) => {
  const administrator = await createAccount({ role: "admin" });

  await signIn(page, administrator);
  await page.goto("/players/new");

  await page.getByLabel("First Name").fill("John");
  await page.getByLabel("Last Name").fill("Smith");

  await page.getByLabel("Email address").fill("invalid-email");

  await page.getByRole("button", { name: "Create player" }).click();

  await expect(
    page.getByText("Enter a valid email address", { exact: true }),
  ).toBeVisible();

  expect(await database.select().from(players)).toHaveLength(0);

  await page.getByLabel("Email address").fill("John@Example.test");

  await page.getByRole("button", { name: "Create player" }).click();

  await expect(page).toHaveURL(/\/players\/?$/);

  await page.getByRole("link", { name: /John Smith/ }).click();

  await expect(
    page.getByText("john@example.test", { exact: true }),
  ).toBeVisible();

  const [createdAccount] = await database
    .select()
    .from(user)
    .where(eq(user.email, "john@example.test"));

  expect(createdAccount).toMatchObject({
    email: "john@example.test",
    role: "user",
  });

  expect(await database.select().from(players)).toHaveLength(1);
});

test("rejects a new player with an email linked to another player", async ({
  page,
  createAccount,
  database,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const existingAccount = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const [existingPlayer] = await database
    .select()
    .from(players)
    .where(eq(players.userId, existingAccount.id));

  await signIn(page, administrator);
  await page.goto("/players/new");

  await page.getByLabel("First Name").fill("Jane");
  await page.getByLabel("Last Name").fill("Smith");
  await page.getByLabel("Email address").fill(existingAccount.email);

  await page.getByRole("button", { name: "Create player" }).click();

  const conflict = page.getByText(
    "This email address is already associated with a user account.",
    { exact: true },
  );

  await expect(conflict).toBeVisible();

  await expect(
    page.getByRole("link", { name: "John Smith", exact: true }),
  ).toHaveAttribute("href", new RegExp(`/players/${existingPlayer.id}/?$`));

  await expect(page).toHaveURL(/\/players\/new\/?$/);

  await expect(page.getByLabel("First Name")).toHaveValue("Jane");
  await expect(page.getByLabel("Last Name")).toHaveValue("Smith");

  await expect(page.getByLabel("Email address")).toHaveValue(
    existingAccount.email,
  );

  expect(await database.select().from(players)).toHaveLength(1);
  expect(await database.select().from(user)).toHaveLength(2);

  // Removing the conflicting email allows player-only creation.
  await page.getByLabel("Email address").clear();

  await expect(conflict).toHaveCount(0);

  await page.getByRole("button", { name: "Create player" }).click();

  await expect(page).toHaveURL(/\/players\/?$/);

  await expect(page.getByRole("link", { name: /Jane Smith/ })).toBeVisible();

  expect(await database.select().from(players)).toHaveLength(2);
  expect(await database.select().from(user)).toHaveLength(2);
});

test("rejects a new player with an email belonging to an unlinked account", async ({
  page,
  createAccount,
  database,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const existingAccount = await createAccount({ role: "user" });

  await signIn(page, administrator);
  await page.goto("/players/new");

  await page.getByLabel("First Name").fill("John");
  await page.getByLabel("Last Name").fill("Smith");
  await page.getByLabel("Email address").fill(existingAccount.email);

  await page.getByRole("button", { name: "Create player" }).click();

  await expect(
    page.getByText(
      "This email address is already associated with a user account.",
      { exact: true },
    ),
  ).toBeVisible();

  await expect(
    page.getByText("The existing account is not associated with a player.", {
      exact: true,
    }),
  ).toBeVisible();

  await expect(page).toHaveURL(/\/players\/new\/?$/);

  expect(await database.select().from(players)).toHaveLength(0);
  expect(await database.select().from(user)).toHaveLength(2);
});
