import { authenticate, expect, test } from "./fixtures";

test.beforeEach(async ({ page, createAccountWithoutPassword }) => {
  const account = await createAccountWithoutPassword({ role: "admin" });

  await authenticate(page, account);
});

test("displays the home page", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", {
      name: "Sicktown Poker",
      exact: true,
    }),
  ).toBeVisible();
});

test("navigates from home to the player roster", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("link", { name: "View players" }).click();

  await expect(page).toHaveURL(/\/players\/?$/);

  await expect(
    page.getByRole("heading", {
      name: "Players",
      exact: true,
    }),
  ).toBeVisible();
});

test("navigates using the mobile menu", async ({ page }) => {
  await page.setViewportSize({
    width: 390,
    height: 844,
  });

  await page.goto("/");

  const menu = page.getByRole("button", {
    name: "Open navigation",
  });

  const navigation = page.getByRole("navigation", {
    name: "Main navigation",
  });

  // Navigation is collapsed by default on mobile.
  await expect(menu).toBeVisible();
  await expect(navigation).toBeHidden();

  // Opening the menu exposes navigation links.
  await menu.click();
  await expect(navigation).toBeVisible();

  // Navigation through the mobile menu.
  await navigation.getByRole("link", { name: "Players" }).click();

  await expect(page).toHaveURL(/\/players\/?$/);

  await expect(
    page.getByRole("heading", { name: "Players", exact: true }),
  ).toBeVisible();

  // Menu automatically closes after navigation.
  await expect(navigation).toBeHidden();
  await expect(menu).toBeVisible();
});
