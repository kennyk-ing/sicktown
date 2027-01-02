import { eq } from "drizzle-orm";
import { rulesets } from "#/db/schema";
import { authenticateAdmin, expect, test } from "./fixtures";
import {
  createFreeroll,
  freeroll,
  openRulesetActions,
} from "./ruleset-helpers";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

test.beforeEach(authenticateAdmin);

test("deletes an unused ruleset after confirmation", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto("/rulesets");

  await page.getByRole("link", { name: /Freeroll/ }).click();

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(ruleset.name);
  await expect(dialog).toContainText("cannot be undone");

  await dialog.getByRole("button", { name: "Delete ruleset" }).click();

  await expect(page).toHaveURL(/\/rulesets\/?$/);

  await expect(page.getByText("No rulesets yet")).toBeVisible();

  await expect(page.getByRole("link", { name: /Freeroll/ })).toHaveCount(0);

  expect(await database.select().from(rulesets)).toHaveLength(0);

  // The deleted detail page must no longer be accessible.
  await page.goto(`/rulesets/${ruleset.id}`);

  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
});

test("cancelling deletion preserves the ruleset", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();

  await expect(
    page.getByRole("button", { name: "Actions", exact: true }),
  ).toBeFocused();
  await expect(page.getByRole("heading", { name: ruleset.name })).toBeVisible();

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored).toEqual(ruleset);
});

test("allows deletion of a retired unused ruleset", async ({
  page,
  database,
}) => {
  const [ruleset] = await database
    .insert(rulesets)
    .values({
      ...freeroll,
      retiredAt: new Date(),
    })
    .returning();

  await page.goto(`/rulesets/${ruleset.id}`);

  await expect(page.getByText("Retired", { exact: true })).toBeVisible();

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete ruleset" })
    .click();

  await expect(page.getByText("No rulesets yet")).toBeVisible();

  expect(await database.select().from(rulesets)).toHaveLength(0);
});

test("rejects deletion when the configuration changes during confirmation", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();

  // Simulate another administrator saving a newer configuration.
  const [updated] = await database
    .update(rulesets)
    .set({
      name: "Revised Freeroll",
      version: ruleset.version + 1,
    })
    .where(eq(rulesets.id, ruleset.id))
    .returning();

  await dialog.getByRole("button", { name: "Delete ruleset" }).click();

  await expect(dialog.getByRole("alert")).toContainText(
    "This ruleset has changed",
  );

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored).toEqual(updated);

  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.reload();

  await expect(
    page.getByRole("heading", { name: "Revised Freeroll" }),
  ).toBeVisible();

  // Deletion is allowed after reviewing the current configuration.
  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  await expect(dialog).toContainText("Revised Freeroll");

  await dialog.getByRole("button", { name: "Delete ruleset" }).click();

  await expect(page.getByText("No rulesets yet")).toBeVisible();
});

test("reports when a ruleset is locked during deletion confirmation", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();

  await database
    .update(rulesets)
    .set({ lockedAt: new Date() })
    .where(eq(rulesets.id, ruleset.id));

  await dialog.getByRole("button", { name: "Delete ruleset" }).click();

  await expect(dialog.getByRole("alert")).toContainText(
    "This ruleset has been locked",
  );

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored.lockedAt).toBeInstanceOf(Date);
});

test("reports when a ruleset disappears during deletion confirmation", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();

  await database.delete(rulesets).where(eq(rulesets.id, ruleset.id));

  await dialog.getByRole("button", { name: "Delete ruleset" }).click();

  await expect(dialog.getByRole("alert")).toContainText(
    "This ruleset no longer exists",
  );
});

test("protects ruleset deletion on the server", async ({
  page,
  request,
  requestFor,
  database,
  createAccount,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  const deletion = waitForServerFunction(
    page,
    "POST",
    (req) => req.postData()?.includes(ruleset.id) === true,
  );

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete ruleset" })
    .click();

  const response = await deletion;

  expect(response.ok()).toBe(true);

  await expect(page.getByText("No rulesets yet")).toBeVisible();

  // Recreate the original record so the captured deletion request
  // would succeed if its permission check were removed.
  await database.insert(rulesets).values(ruleset);

  for (const role of [
    "anonymous",
    "user",
    "scorekeeper",
    "tournamentDirector",
  ] as const) {
    await test.step(role, async () => {
      let client = request;

      if (role !== "anonymous") {
        const account = await createAccount({
          role,
          linkedPlayer: {
            firstName: "Test",
            lastName: role,
          },
        });

        client = await requestFor(account);
      }

      const denied = await replayServerFunction(client, response.request());

      expect(denied.status()).toBe(role === "anonymous" ? 401 : 403);

      const [stored] = await database
        .select()
        .from(rulesets)
        .where(eq(rulesets.id, ruleset.id));

      expect(stored).toEqual(ruleset);
    });
  }
});

test("opens and cancels deletion using the keyboard", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  const actions = page.getByRole("button", {
    name: "Actions",
    exact: true,
  });

  await expect(actions).toBeEnabled();

  await actions.press("Enter");

  // Wait for keyboard focus to enter the menu before pressing End.
  await expect(
    page.getByRole("menuitem", { name: "Edit ruleset" }),
  ).toBeFocused();

  await page.keyboard.press("End");

  const item = page.getByRole("menuitem", {
    name: "Delete ruleset",
  });

  await expect(item).toBeFocused();

  await page.keyboard.press("Enter");

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();
  await expect(page.getByRole("menu")).toBeHidden();

  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(dialog).toBeHidden();
  await expect(actions).toBeFocused();
});
