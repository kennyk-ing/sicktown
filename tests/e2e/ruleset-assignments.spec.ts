import { eq } from "drizzle-orm";
import { rulesets, tournamentHistory, tournaments } from "#/db/schema";
import { authenticateAdmin, expect, test } from "./fixtures";
import { createFreeroll, openRulesetActions } from "./ruleset-helpers";

test.beforeEach(authenticateAdmin);

test("confirms shared ruleset changes and records the optional reason", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await database.insert(tournaments).values([
    {
      name: "Winter Tournament",
      status: "scheduled",
      scheduledAt: new Date("2099-01-17T02:00:00Z"),
      rulesetId: ruleset.id,
    },
    {
      name: "Spring Tournament",
      status: "postponed",
      scheduledAt: new Date("2099-03-15T02:00:00Z"),
      rulesetId: ruleset.id,
    },
    {
      name: "Private Tournament",
      status: "draft",
      rulesetId: ruleset.id,
    },
    {
      name: "Cancelled Tournament",
      status: "cancelled",
      scheduledAt: new Date("2099-04-15T02:00:00Z"),
      rulesetId: ruleset.id,
    },
  ]);

  const detailUrl = `/rulesets/${ruleset.id}`;

  await page.goto(`${detailUrl}/edit`);

  await page.getByLabel("Player capacity").fill("30");
  await page.getByRole("button", { name: "Save changes" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Winter Tournament");
  await expect(dialog).toContainText("Spring Tournament");
  await expect(dialog).toContainText("Scheduled");
  await expect(dialog).toContainText("Postponed");
  await expect(dialog).not.toContainText("Private Tournament");
  await expect(dialog).not.toContainText("Cancelled Tournament");

  await expect(dialog.getByRole("listitem")).toHaveCount(2);

  // Opening the confirmation dialog must not save anything.
  const [before] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(before.playerCapacity).toBe(24);
  expect(before.version).toBe(1);

  await dialog
    .getByLabel("Reason for change")
    .fill("Added another poker table");

  await dialog.getByRole("button", { name: "Apply ruleset changes" }).click();

  await expect(page).toHaveURL(new RegExp(`${detailUrl}/?$`));
  await expect(page.getByText("Ruleset updated")).toBeVisible();

  const [after] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(after.playerCapacity).toBe(30);
  expect(after.version).toBe(2);

  const history = await database.select().from(tournamentHistory);

  expect(history).toHaveLength(2);

  for (const entry of history) {
    expect(entry).toMatchObject({
      action: "rulesetUpdated",
      reason: "Added another poker table",
      snapshot: {
        ruleset: {
          playerLimits: { cap: 30 },
        },
      },
    });
  }
});

test("cancelling shared ruleset changes preserves the unsaved form", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await database.insert(tournaments).values({
    name: "Winter Tournament",
    status: "scheduled",
    scheduledAt: new Date("2099-01-17T02:00:00Z"),
    rulesetId: ruleset.id,
  });

  await page.goto(`/rulesets/${ruleset.id}/edit`);

  const capacity = page.getByLabel("Player capacity");
  const save = page.getByRole("button", { name: "Save changes" });

  await capacity.fill("30");
  await save.click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();

  await dialog.getByLabel("Reason for change").fill("Discard this reason");

  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();
  await expect(save).toBeFocused();
  await expect(capacity).toHaveValue("30");

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored.playerCapacity).toBe(24);
  expect(stored.version).toBe(1);

  expect(await database.select().from(tournamentHistory)).toEqual([]);

  // A subsequent confirmation starts with an empty reason.
  await save.click();

  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Reason for change")).toHaveValue("");

  await dialog.getByRole("button", { name: "Apply ruleset changes" }).click();

  await expect(page).toHaveURL(new RegExp(`/rulesets/${ruleset.id}/?$`));

  const [entry] = await database.select().from(tournamentHistory);

  expect(entry.reason).toBeNull();
});

test("saves changes to draft-only rulesets without confirmation", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await database.insert(tournaments).values({
    name: "Private Tournament",
    status: "draft",
    rulesetId: ruleset.id,
  });

  await page.goto(`/rulesets/${ruleset.id}/edit`);

  await page.getByLabel("Player capacity").fill("30");
  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(page).toHaveURL(new RegExp(`/rulesets/${ruleset.id}/?$`));

  expect(await database.select().from(tournamentHistory)).toEqual([]);
});

test("prevents retiring a ruleset assigned to an active tournament", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await database.insert(tournaments).values({
    status: "scheduled",
    scheduledAt: new Date("2099-01-17T02:00:00Z"),
    rulesetId: ruleset.id,
  });

  await page.goto(`/rulesets/${ruleset.id}`);
  await openRulesetActions(page);

  await page.getByRole("menuitem", { name: "Retire ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await dialog.getByRole("button", { name: "Retire ruleset" }).click();

  await expect(dialog.getByRole("alert")).toContainText(
    "This ruleset is assigned",
  );

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored.retiredAt).toBeNull();
});

test("prevents deleting a ruleset referenced by a cancelled tournament", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await database.insert(tournaments).values({
    status: "cancelled",
    scheduledAt: new Date("2099-01-17T02:00:00Z"),
    rulesetId: ruleset.id,
  });

  await page.goto(`/rulesets/${ruleset.id}`);
  await openRulesetActions(page);

  await page.getByRole("menuitem", { name: "Delete ruleset" }).click();

  const dialog = page.getByRole("alertdialog");

  await dialog.getByRole("button", { name: "Delete ruleset" }).click();

  await expect(dialog.getByRole("alert")).toContainText(
    "This ruleset is still referenced",
  );

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored.id).toBe(ruleset.id);
});

test("requires review of newly affected tournaments without losing the reason", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await database.insert(tournaments).values({
    name: "Winter Tournament",
    status: "scheduled",
    scheduledAt: new Date("2099-01-17T02:00:00Z"),
    rulesetId: ruleset.id,
  });

  await page.goto(`/rulesets/${ruleset.id}/edit`);

  await page.getByLabel("Player capacity").fill("30");
  await page.getByRole("button", { name: "Save changes" }).click();

  const dialog = page.getByRole("alertdialog");
  const reason = dialog.getByLabel("Reason for change");
  const apply = dialog.getByRole("button", {
    name: "Apply ruleset changes",
  });

  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveCount(1);

  await reason.fill("Added another poker table");

  // Publish another tournament while the administrator is reviewing.
  await database.insert(tournaments).values({
    name: "Spring Tournament",
    status: "scheduled",
    scheduledAt: new Date("2099-03-15T02:00:00Z"),
    rulesetId: ruleset.id,
  });

  await apply.click();

  await expect(dialog.getByRole("alert")).toContainText(
    "Additional tournaments are affected",
  );

  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await expect(dialog).toContainText("Winter Tournament");
  await expect(dialog).toContainText("Spring Tournament");
  await expect(reason).toHaveValue("Added another poker table");

  const [before] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(before.version).toBe(1);
  expect(before.playerCapacity).toBe(24);
  expect(await database.select().from(tournamentHistory)).toEqual([]);

  await apply.click();

  await expect(page).toHaveURL(new RegExp(`/rulesets/${ruleset.id}/?$`));

  const history = await database.select().from(tournamentHistory);

  expect(history).toHaveLength(2);

  for (const entry of history) {
    expect(entry.reason).toBe("Added another poker table");
  }
});

test("returns focus to reload when a shared ruleset becomes stale during confirmation", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await database.insert(tournaments).values({
    name: "Winter Tournament",
    status: "scheduled",
    scheduledAt: new Date("2099-01-17T02:00:00Z"),
    rulesetId: ruleset.id,
  });

  await page.goto(`/rulesets/${ruleset.id}/edit`);

  const capacity = page.getByLabel("Player capacity");
  const save = page.getByRole("button", { name: "Save changes" });

  await capacity.fill("30");
  await save.click();

  const dialog = page.getByRole("alertdialog");
  const apply = dialog.getByRole("button", {
    name: "Apply ruleset changes",
  });

  await expect(dialog).toBeVisible();

  // Simulate another saved edit while confirmation is pending.
  await database
    .update(rulesets)
    .set({
      playerCapacity: 40,
      version: 2,
    })
    .where(eq(rulesets.id, ruleset.id));

  await apply.click();

  await expect(dialog.getByRole("alert")).toContainText(
    "This ruleset has changed",
  );

  await expect(apply).toBeDisabled();

  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();
  await expect(save).toBeDisabled();
  await expect(capacity).toHaveValue("30");

  const reload = page.getByRole("button", { name: "Reload ruleset" });

  await expect(reload).toBeFocused();

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored.version).toBe(2);
  expect(stored.playerCapacity).toBe(40);

  expect(await database.select().from(tournamentHistory)).toEqual([]);
});
