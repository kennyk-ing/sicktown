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

test("retires and restores a ruleset through its detail page", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  const edit = page.getByRole("menuitem", { name: "Edit ruleset" });
  const retiredBadge = page.getByText("Retired", { exact: true });
  const menu = page.getByRole("menu");

  await expect(retiredBadge).toHaveCount(0);

  await openRulesetActions(page);
  await expect(edit).toBeVisible();

  await page.getByRole("menuitem", { name: "Retire ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(ruleset.name);

  await dialog.getByRole("button", { name: "Retire ruleset" }).click();

  await expect(dialog).toBeHidden();
  await expect(retiredBadge).toBeVisible();

  await openRulesetActions(page);

  await expect(edit).toHaveCount(0);

  await expect(
    page.getByRole("menuitem", { name: "Restore ruleset" }),
  ).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  // The list must also reflect the updated status.
  await page.getByRole("link", { name: "Back to rulesets" }).click();

  const entry = page.getByRole("link", { name: /Freeroll/ });

  await expect(entry.getByText("Retired")).toBeVisible();

  await entry.click();

  await openRulesetActions(page);

  await page.getByRole("menuitem", { name: "Restore ruleset" }).click();

  await expect(menu).toBeHidden();
  await expect(retiredBadge).toHaveCount(0);

  await openRulesetActions(page);

  await expect(edit).toBeVisible();

  await expect(
    page.getByRole("menuitem", { name: "Retire ruleset" }),
  ).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await page.getByRole("link", { name: "Back to rulesets" }).click();

  await expect(entry).toBeVisible();
  await expect(entry.getByText("Retired")).toHaveCount(0);
});

test("cancelling retirement leaves the ruleset unchanged", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Retire ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();

  await expect(
    page.getByRole("button", { name: "Actions", exact: true }),
  ).toBeFocused();
  await openRulesetActions(page);
  await expect(
    page.getByRole("menuitem", { name: "Edit ruleset" }),
  ).toBeVisible();

  await expect(page.getByText("Retired", { exact: true })).toHaveCount(0);

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored).toEqual(ruleset);
});

test("hides edit and delete actions while retiring and restoring a locked ruleset", async ({
  page,
  database,
}) => {
  const [ruleset] = await database
    .insert(rulesets)
    .values({
      ...freeroll,
      lockedAt: new Date(),
    })
    .returning();

  await page.goto(`/rulesets/${ruleset.id}`);

  const lockedBadge = page.getByText("Locked", { exact: true });
  const retiredBadge = page.getByText("Retired", { exact: true });
  const edit = page.getByRole("menuitem", { name: "Edit ruleset" });

  const deleteAction = page.getByRole("menuitem", { name: "Delete ruleset" });

  await expect(lockedBadge).toBeVisible();
  await openRulesetActions(page);
  await expect(deleteAction).toHaveCount(0);
  await expect(edit).toHaveCount(0);

  await page.getByRole("menuitem", { name: "Retire ruleset" }).click();

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Retire ruleset" })
    .click();

  await expect(retiredBadge).toBeVisible();
  await expect(lockedBadge).toBeVisible();

  await openRulesetActions(page);
  await expect(deleteAction).toHaveCount(0);
  await expect(edit).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Restore ruleset" }).click();

  await expect(page.getByRole("menu")).toBeHidden();
  await expect(retiredBadge).toHaveCount(0);
  await expect(lockedBadge).toBeVisible();
  await openRulesetActions(page);
  await expect(deleteAction).toHaveCount(0);
  await expect(edit).toHaveCount(0);

  await expect(
    page.getByRole("menuitem", { name: "Duplicate ruleset" }),
  ).toBeVisible();
});

test("protects retirement and restoration on the server", async ({
  page,
  request,
  requestFor,
  database,
  createAccount,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Retire ruleset" }).click();

  const retirement = waitForServerFunction(
    page,
    "POST",
    (req) => req.postData()?.includes(ruleset.id) === true,
  );

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Retire ruleset" })
    .click();

  const retired = await retirement;

  expect(retired.ok()).toBe(true);

  await expect(page.getByRole("alertdialog")).toBeHidden();
  await openRulesetActions(page);
  const restore = page.getByRole("menuitem", {
    name: "Restore ruleset",
  });

  await expect(restore).toBeVisible();

  const restoration = waitForServerFunction(
    page,
    "POST",
    (req) => req.postData()?.includes(ruleset.id) === true,
  );

  await restore.click();

  await expect(page.getByRole("menu")).toBeHidden();

  const restored = await restoration;

  expect(restored.ok()).toBe(true);

  await expect(page.getByText("Retired", { exact: true })).toHaveCount(0);
  await openRulesetActions(page);
  await expect(
    page.getByRole("menuitem", { name: "Retire ruleset" }),
  ).toBeVisible();

  const clients = [
    {
      role: "anonymous",
      client: request,
      expectedStatus: 401,
    },
  ];

  for (const role of ["user", "scorekeeper", "tournamentDirector"] as const) {
    const account = await createAccount({
      role,
      linkedPlayer: {
        firstName: "Test",
        lastName: role,
      },
    });

    clients.push({
      role,
      client: await requestFor(account),
      expectedStatus: 403,
    });
  }

  // Each request must be valid for the current database state.
  for (const operation of [
    {
      name: "retirement",
      original: retired.request(),
      retiredAt: null,
    },
    {
      name: "restoration",
      original: restored.request(),
      retiredAt: new Date(),
    },
  ]) {
    await database
      .update(rulesets)
      .set({ retiredAt: operation.retiredAt })
      .where(eq(rulesets.id, ruleset.id));

    const [before] = await database
      .select()
      .from(rulesets)
      .where(eq(rulesets.id, ruleset.id));

    for (const { role, client, expectedStatus } of clients) {
      await test.step(`rejects ${operation.name} by ${role}`, async () => {
        const response = await replayServerFunction(client, operation.original);

        expect(response.status()).toBe(expectedStatus);

        const [after] = await database
          .select()
          .from(rulesets)
          .where(eq(rulesets.id, ruleset.id));

        expect(after).toEqual(before);
      });
    }
  }
});
