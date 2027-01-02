import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { bonusOptions, rulesets } from "#/db/schema";
import { authenticateAdmin, expect, test } from "./fixtures";
import {
  createFreeroll,
  freeroll,
  openRulesetActions,
} from "./ruleset-helpers";

test.beforeEach(authenticateAdmin);

test("duplicates a ruleset as an independent editable configuration", async ({
  page,
  database,
}) => {
  const [source] = await database
    .insert(rulesets)
    .values({
      ...freeroll,
      name: "Spring",
      description: "Regular season rules",
      version: 4,
    })
    .returning();

  const [originalBonus] = await database
    .insert(bonusOptions)
    .values({
      rulesetId: source.id,
      name: "Early Arrival",
      chips: 500,
    })
    .returning();

  await page.goto(`/rulesets/${source.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Duplicate ruleset" }).click();

  await expect(
    page.getByRole("heading", { name: "Duplicate ruleset" }),
  ).toBeVisible();

  await expect(page.getByText("Spring", { exact: true })).toBeVisible();

  const name = page.locator("#name");

  await expect(name).toHaveValue("");

  await expect(page.getByLabel("Description (optional)")).toHaveValue(
    "Regular season rules",
  );

  await expect(page.getByLabel("Minimum players")).toHaveValue("12");
  await expect(page.getByLabel("Player capacity")).toHaveValue("24");

  const bonuses = page.getByRole("group", {
    name: "Bonuses",
    exact: true,
  });

  await expect(
    bonuses.getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("Early Arrival");

  await expect(bonuses.getByLabel("Chips")).toHaveValue("500");

  const create = page.getByRole("button", { name: "Create ruleset" });

  // A duplicate must have its own name.
  await create.click();

  await expect(page.getByText("Ruleset name is required")).toBeVisible();

  await name.fill("SPRING");
  await create.click();

  await expect(
    page.getByText("A ruleset with this name already exists"),
  ).toBeVisible();

  await name.fill("Summer");
  await page.getByLabel("Player capacity").fill("30");
  await bonuses.getByLabel("Chips").fill("750");

  await create.click();

  await expect(page.getByRole("heading", { name: "Summer" })).toBeVisible();

  const [duplicate] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.name, "Summer"));

  expect(duplicate.id).not.toBe(source.id);

  expect(duplicate).toMatchObject({
    description: source.description,
    minimumPlayers: source.minimumPlayers,
    playerCapacity: 30,
    version: 1,
    lockedAt: null,
    retiredAt: null,
  });

  const [copiedBonus] = await database
    .select()
    .from(bonusOptions)
    .where(eq(bonusOptions.rulesetId, duplicate.id));

  expect(copiedBonus.id).not.toBe(originalBonus.id);

  expect(copiedBonus).toMatchObject({
    name: "Early Arrival",
    chips: 750,
  });

  // The original configuration and its child records must remain untouched.
  const [unchanged] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, source.id));

  expect(unchanged).toEqual(source);

  const originalBonuses = await database
    .select()
    .from(bonusOptions)
    .where(eq(bonusOptions.rulesetId, source.id));

  expect(originalBonuses).toEqual([originalBonus]);
});

for (const status of ["locked", "retired", "locked and retired"] as const) {
  test(`allows duplication of a ${status} ruleset`, async ({
    page,
    database,
  }) => {
    const [source] = await database
      .insert(rulesets)
      .values({
        ...freeroll,
        name: `${status} original`,
        lockedAt: status !== "retired" ? new Date() : null,
        retiredAt: status !== "locked" ? new Date() : null,
      })
      .returning();

    await page.goto(`/rulesets/${source.id}`);

    await openRulesetActions(page);
    await page.getByRole("menuitem", { name: "Duplicate ruleset" }).click();

    await expect(
      page.getByRole("heading", { name: "Duplicate ruleset" }),
    ).toBeVisible();

    const newName = `${status} copy`;

    await page.locator("#name").fill(newName);

    await page.getByRole("button", { name: "Create ruleset" }).click();

    await expect(page.getByRole("heading", { name: newName })).toBeVisible();

    await openRulesetActions(page);
    await expect(
      page.getByRole("menuitem", { name: "Edit ruleset" }),
    ).toBeVisible();

    const [duplicate] = await database
      .select()
      .from(rulesets)
      .where(eq(rulesets.name, newName));

    expect(duplicate).toMatchObject({
      lockedAt: null,
      retiredAt: null,
      version: 1,
    });
  });
}

test("rejects invalid and missing duplication sources", async ({ page }) => {
  const notFound = page.getByRole("heading", {
    name: "Page not found",
  });

  await page.goto("/rulesets/new?duplicateFrom=invalid");

  await expect(notFound).toBeVisible();

  await page.goto(`/rulesets/new?duplicateFrom=${randomUUID()}`);

  await expect(notFound).toBeVisible();
});

test("cancelling duplication leaves normal creation blank", async ({
  page,
  database,
}) => {
  const source = await createFreeroll(database);

  await page.goto(`/rulesets/${source.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Duplicate ruleset" }).click();

  await expect(page.getByLabel("Player capacity")).toHaveValue("24");

  await page.locator("#name").fill("Discarded copy");

  await page.getByRole("link", { name: "Cancel" }).click();

  await page.getByRole("link", { name: "Create ruleset" }).click();

  await expect(
    page.getByRole("heading", { name: "Create ruleset" }),
  ).toBeVisible();

  await expect(page.locator("#name")).toHaveValue("");
  await expect(page.getByLabel("Player capacity")).toHaveValue("");
  await expect(page.getByLabel("Minimum players")).toHaveValue("");

  expect(await database.select().from(rulesets)).toHaveLength(1);
});
