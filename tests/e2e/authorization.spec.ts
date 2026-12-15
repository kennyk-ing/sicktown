import { expect, signIn, test } from "./fixtures";

test("allows linked users to view but not manage players", async ({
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

  await signIn(page, account);

  // Read access to the player roster.
  await page.goto("/players");

  const player = page.getByRole("link", { name: /John Smith/ });

  await expect(player).toBeVisible();

  // Administrator-only creation controls are unavailable.
  await expect(page.getByRole("link", { name: "Add player" })).toHaveCount(0);

  // Read access to individual player records.
  await player.click();

  await expect(
    page.getByRole("heading", {
      name: "John Smith",
      exact: true,
    }),
  ).toBeVisible();

  await expect(page.getByRole("link", { name: "Edit player" })).toHaveCount(0);

  const playerPath = new URL(page.url()).pathname.replace(/\/$/, "");

  // Direct navigation cannot bypass administrator route guards.
  await page.goto(`${playerPath}/edit`);

  await expect(page).toHaveURL(/\/access-denied$/);

  await page.goto("/players/new");

  await expect(page).toHaveURL(/\/access-denied$/);
});

test("denies league access to unlinked users", async ({
  page,
  createAccount,
}) => {
  const account = await createAccount({ role: "user" });

  await signIn(page, account);
  await page.goto("/");

  await expect(page).toHaveURL(/\/access-denied$/);

  await expect(
    page.getByText(
      "Your account does not currently have league access. Contact an administrator for assistance.",
      { exact: true },
    ),
  ).toBeVisible();

  // League navigation is unavailable.
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toHaveCount(0);

  // Direct navigation cannot bypass the league access guard.
  await page.goto("/players");

  await expect(page).toHaveURL(/\/access-denied$/);
});
