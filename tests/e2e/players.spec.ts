import { authenticate, expect, test } from "./fixtures";

test.beforeEach(async ({ page, createAccount }) => {
  const account = await createAccount({ role: "admin" });

  await authenticate(page, account);
});

test("creates a player", async ({ page }) => {
  await page.goto("/players");

  await page.getByRole("link", { name: "Add player" }).click();

  await page.getByLabel("First Name").fill("John");
  await page.getByLabel("Last Name").fill("Smith");

  await page.getByRole("button", { name: "Create player" }).click();

  await expect(page).toHaveURL(/\/players\/?$/);

  await expect(page.getByRole("link", { name: /John Smith/ })).toBeVisible();
});

test("rejects empty player names", async ({ page }) => {
  await page.goto("/players/new");

  await page.getByRole("button", { name: "Create player" }).click();

  await expect(
    page.getByText("First name is required", { exact: true }),
  ).toBeVisible();

  await expect(
    page.getByText("Last name is required", { exact: true }),
  ).toBeVisible();

  await expect(page).toHaveURL(/\/players\/new\/?$/);
});

test("omits default roster search parameters", async ({ page }) => {
  await page.goto("/players");

  const search = page.getByRole("searchbox", {
    name: "Search players",
  });

  await search.fill("John");

  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("q") === "John" && !url.searchParams.has("status"),
  );

  await search.fill("");

  await expect(page).toHaveURL(/\/players\/?$/);
});

test("edits an existing player", async ({ page, seedPlayers }) => {
  await seedPlayers([{ firstName: "John", lastName: "Smith" }]);

  await page.goto("/players");

  await page.getByRole("link", { name: /John Smith/ }).click();
  await page.getByRole("link", { name: "Edit player" }).click();

  await page.getByLabel("First Name").fill("Jonathan");
  await page.getByRole("button", { name: "Save changes" }).click();

  const heading = page.getByRole("heading", {
    name: "Jonathan Smith",
    exact: true,
  });

  await expect(heading).toBeVisible();

  await page.reload();

  await expect(heading).toBeVisible();
});

test("deactivates an existing player", async ({ page, seedPlayers }) => {
  await seedPlayers([{ firstName: "John", lastName: "Smith" }]);

  await page.goto("/players");

  await page.getByRole("link", { name: /John Smith/ }).click();
  await page.getByRole("link", { name: "Edit player" }).click();

  const checkbox = page.getByRole("checkbox", {
    name: "Active member",
  });

  await expect(checkbox).toBeChecked();
  await checkbox.uncheck();

  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(page.getByText("Inactive", { exact: true })).toBeVisible();

  await page.reload();

  await expect(page.getByText("Inactive", { exact: true })).toBeVisible();
});

test("filters players by name and membership status", async ({
  page,
  seedPlayers,
}) => {
  await seedPlayers([
    { firstName: "John", lastName: "Smith" },
    { firstName: "Alice", lastName: "Smith", isActive: false },
    { firstName: "Bob", lastName: "Jones" },
  ]);

  await page.goto("/players");

  const john = page.getByRole("link", { name: /John Smith/ });
  const alice = page.getByRole("link", { name: /Alice Smith/ });
  const bob = page.getByRole("link", { name: /Bob Jones/ });

  const search = page.getByRole("searchbox", {
    name: "Search players",
  });

  const status = page.getByRole("combobox", {
    name: "Membership status",
  });

  // Default roster includes active and inactive players.
  await expect(john).toBeVisible();
  await expect(alice).toBeVisible();
  await expect(bob).toBeVisible();

  // Case-insensitive name searching.
  await search.fill("smith");

  await expect(john).toBeVisible();
  await expect(alice).toBeVisible();
  await expect(bob).toHaveCount(0);

  // Combined name and membership filters.
  await status.selectOption("inactive");

  await expect(john).toHaveCount(0);
  await expect(alice).toBeVisible();

  // Filter state persists across page reloads.
  await page.reload();

  await expect(search).toHaveValue("smith");
  await expect(status).toHaveValue("inactive");
  await expect(alice).toBeVisible();
  await expect(john).toHaveCount(0);
  await expect(bob).toHaveCount(0);

  // Empty search results.
  await search.fill("nonexistent");

  await expect(
    page.getByText("No matching players", { exact: true }),
  ).toBeVisible();

  // Clearing filters restores the default URL and roster.
  await page.getByRole("button", { name: "Clear filters" }).click();

  await expect(page).toHaveURL(/\/players\/?$/);

  await expect(john).toBeVisible();
  await expect(alice).toBeVisible();
  await expect(bob).toBeVisible();
});

test("preserves consecutive search deletions", async ({ page }) => {
  await page.goto("/players?q=John");

  const search = page.getByRole("searchbox", {
    name: "Search players",
  });

  await expect(search).toBeEnabled();
  await expect(search).toHaveValue("John");
  await search.press("End");

  for (let i = 0; i < 4; i++) {
    await search.press("Backspace");
  }

  await expect(search).toHaveValue("");
  await expect(page).toHaveURL(/\/players\/?$/);
});

test("preserves cursor position when editing search text", async ({ page }) => {
  await page.goto("/players?q=Jothan");

  const search = page.getByRole("searchbox", {
    name: "Search players",
  });

  await expect(search).toBeEnabled();
  await expect(search).toHaveValue("Jothan");

  await search.press("Home");
  await search.press("ArrowRight");
  await search.press("ArrowRight");

  await search.pressSequentially("na");

  await expect(search).toHaveValue("Jonathan");

  await expect(page).toHaveURL(
    (url) => url.searchParams.get("q") === "Jonathan",
  );

  await expect(search).toHaveJSProperty("selectionStart", 4);
  await expect(search).toHaveJSProperty("selectionEnd", 4);
});

test("preserves consecutive search keystrokes and membership changes", async ({
  page,
}) => {
  await page.goto("/players");

  const search = page.getByRole("searchbox", {
    name: "Search players",
  });

  const status = page.getByRole("combobox", {
    name: "Membership status",
  });

  await expect(search).toBeEnabled();

  await search.pressSequentially("Jonathan");
  await status.selectOption("inactive");

  await expect(search).toHaveValue("Jonathan");
  await expect(status).toHaveValue("inactive");

  await expect(page).toHaveURL((url) => {
    return (
      url.searchParams.get("q") === "Jonathan" &&
      url.searchParams.get("status") === "inactive"
    );
  });
});
