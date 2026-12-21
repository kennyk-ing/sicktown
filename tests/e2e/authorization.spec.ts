import { authenticate, expect, test } from "./fixtures";

test("allows ordinary users to view but not manage players", async ({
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

  await authenticate(page, account);

  // Read access to the player roster.
  await page.goto("/players");

  const player = page.getByRole("link", { name: /John Smith/ });

  await expect(player).toBeVisible();

  // Player creation controls are unavailable.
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

  // Direct navigation cannot bypass permission checks.
  await page.goto(`${playerPath}/edit`);

  await expect(page).toHaveURL(/\/access-denied$/);

  await page.goto("/players/new");

  await expect(page).toHaveURL(/\/access-denied$/);
});

test("allows tournament directors to create but not edit players", async ({
  page,
  createAccount,
}) => {
  const account = await createAccount({
    role: "tournamentDirector",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  await authenticate(page, account);
  await page.goto("/players");

  await page.getByRole("link", { name: "Add player" }).click();

  await page.getByLabel("First Name").fill("Jane");
  await page.getByLabel("Last Name").fill("Smith");

  await page.getByRole("button", { name: "Create player" }).click();

  await expect(page).toHaveURL(/\/players\/?$/);

  await page.getByRole("link", { name: /Jane Smith/ }).click();

  await expect(
    page.getByRole("heading", { name: "Jane Smith", exact: true }),
  ).toBeVisible();

  await expect(page.getByRole("link", { name: "Edit player" })).toHaveCount(0);

  const playerPath = new URL(page.url()).pathname.replace(/\/$/, "");

  await page.goto(`${playerPath}/edit`);

  await expect(page).toHaveURL(/\/access-denied$/);
});

test("restricts ruleset management to administrators", async ({
  page,
  createAccount,
}) => {
  const account = await createAccount({
    role: "tournamentDirector",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  await authenticate(page, account);
  await page.goto("/");

  await expect(page.getByRole("link", { name: "Rulesets" })).toHaveCount(0);

  await page.goto("/rulesets");

  await expect(page).toHaveURL(/\/access-denied$/);
});
