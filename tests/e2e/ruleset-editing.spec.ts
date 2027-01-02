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

test("edits a ruleset and displays the saved changes", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}`);

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Edit ruleset" }).click();

  await expect(
    page.getByRole("heading", { name: "Edit ruleset" }),
  ).toBeVisible();

  const name = page.locator("#name");

  await expect(name).toHaveValue("Freeroll");
  await expect(page.getByLabel("Minimum players")).toHaveValue("12");
  await expect(page.getByLabel("Player capacity")).toHaveValue("24");

  await name.fill("Winter Freeroll");
  await page.getByLabel("Player capacity").fill("30");

  await page.getByRole("button", { name: "Create bonus" }).click();

  const bonuses = page.getByRole("group", {
    name: "Bonuses",
    exact: true,
  });

  await bonuses
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Early Arrival");

  await bonuses.getByLabel("Chips").fill("500");

  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(
    page.getByRole("heading", { name: "Winter Freeroll" }),
  ).toBeVisible();

  await expect(
    page.getByRole("row", { name: "Early Arrival 500" }),
  ).toBeVisible();

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Edit ruleset" }).click();

  await expect(name).toHaveValue("Winter Freeroll");
  await expect(page.getByLabel("Player capacity")).toHaveValue("30");

  await expect(
    bonuses.getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("Early Arrival");
});

test("disables saving when changes are reverted", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}/edit`);

  const save = page.getByRole("button", { name: "Save changes" });
  const capacity = page.getByLabel("Player capacity");

  await expect(capacity).toBeEnabled();
  await expect(save).toBeDisabled();

  await capacity.fill("30");
  await expect(save).toBeEnabled();

  await capacity.fill("24");
  await expect(save).toBeDisabled();

  await page.getByRole("button", { name: "Create bonus" }).click();
  await expect(save).toBeEnabled();

  await page.getByRole("button", { name: "Remove bonus 1" }).click();
  await expect(save).toBeDisabled();
});

test("cancels editing without changing the ruleset", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}/edit`);

  await page
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Discarded changes");

  await page.getByRole("link", { name: "Cancel" }).click();

  await expect(page.getByRole("heading", { name: "Freeroll" })).toBeVisible();

  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored).toEqual(ruleset);
});

test("allows correction of a duplicate name while editing", async ({
  page,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  await database.insert(rulesets).values({
    ...freeroll,
    name: "Winter",
  });

  await page.goto(`/rulesets/${ruleset.id}/edit`);

  const name = page.getByRole("textbox", {
    name: "Name",
    exact: true,
  });

  const save = page.getByRole("button", { name: "Save changes" });

  await name.fill("WINTER");
  await page.getByLabel("Player capacity").fill("30");
  await save.click();

  const conflict = page.getByText("A ruleset with this name already exists");

  await expect(conflict).toBeVisible();
  await expect(name).toBeFocused();

  await name.fill("Summer");

  await expect(conflict).toBeHidden();
  await expect(page.getByLabel("Player capacity")).toHaveValue("30");

  await save.click();

  await expect(page.getByRole("heading", { name: "Summer" })).toBeVisible();
});

for (const status of ["locked", "retired"] as const) {
  test(`prevents editing a ${status} ruleset`, async ({ page, database }) => {
    const [ruleset] = await database
      .insert(rulesets)
      .values({
        ...freeroll,
        name: `${status} ruleset`,
        lockedAt: status === "locked" ? new Date() : null,
        retiredAt: status === "retired" ? new Date() : null,
      })
      .returning();

    const detailUrl = `/rulesets/${ruleset.id}`;

    await page.goto(detailUrl);

    await expect(
      page.getByRole("heading", { name: ruleset.name }),
    ).toBeVisible();

    await openRulesetActions(page);
    await expect(
      page.getByRole("menuitem", { name: "Edit ruleset" }),
    ).toHaveCount(0);

    // Direct navigation must enforce the same restriction.
    await page.goto(`${detailUrl}/edit`);

    await expect(page).toHaveURL(new RegExp(`${detailUrl}/?$`));

    await expect(
      page.getByRole("heading", { name: ruleset.name }),
    ).toBeVisible();
  });
}

test("preserves a stale draft and displays the conflict within the viewport", async ({
  page,
  context,
  database,
}) => {
  const ruleset = await createFreeroll(database);

  const editUrl = `/rulesets/${ruleset.id}/edit`;
  const otherTab = await context.newPage();

  // Both tabs must begin with the same configuration version.
  await Promise.all([page.goto(editUrl), otherTab.goto(editUrl)]);

  const capacity = page.getByLabel("Player capacity");
  const otherCapacity = otherTab.getByLabel("Player capacity");

  await expect(capacity).toHaveValue("24");
  await expect(otherCapacity).toHaveValue("24");

  await capacity.fill("30");
  await otherCapacity.fill("40");

  // The first tab saves successfully.
  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(page.getByRole("heading", { name: "Freeroll" })).toBeVisible();

  // A short viewport reproduces the original off-screen warning.
  await otherTab.setViewportSize({ width: 390, height: 700 });

  const save = otherTab.getByRole("button", { name: "Save changes" });

  await save.click();

  const warning = otherTab.getByRole("heading", {
    name: "This ruleset has changed",
  });

  const reload = otherTab.getByRole("button", {
    name: "Reload ruleset",
  });

  await expect(warning).toBeVisible();
  await expect(warning).toBeInViewport({ ratio: 1 });
  await expect(reload).toBeInViewport({ ratio: 1 });

  await expect(save).toBeDisabled();
  await expect(otherCapacity).toHaveValue("40");

  // The unsuccessful submission must not overwrite the first edit.
  const [stored] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(stored.playerCapacity).toBe(30);
  expect(stored.version).toBe(2);

  // Explicitly discard the stale draft and retrieve the latest version.
  await reload.click();

  await expect(warning).toHaveCount(0);
  await expect(otherCapacity).toHaveValue("30");
  await expect(save).toBeDisabled();

  // Editing should work again with the refreshed version.
  await otherCapacity.fill("36");
  await save.click();

  await expect(
    otherTab.getByRole("heading", { name: "Freeroll" }),
  ).toBeVisible();

  const [updated] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

  expect(updated.playerCapacity).toBe(36);
  expect(updated.version).toBe(3);

  await otherTab.close();
});

test("protects ruleset updates on the server", async ({
  page,
  request,
  requestFor,
  database,
  createAccount,
}) => {
  const ruleset = await createFreeroll(database);

  await page.goto(`/rulesets/${ruleset.id}/edit`);

  await page
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("ProtectedUpdate");

  const update = waitForServerFunction(
    page,
    "POST",
    (req) => req.postData()?.includes("ProtectedUpdate") === true,
  );

  await page.getByRole("button", { name: "Save changes" }).click();

  const response = await update;

  expect(response.ok()).toBe(true);

  await expect(
    page.getByRole("heading", { name: "ProtectedUpdate" }),
  ).toBeVisible();

  // Restore the original name and version so the captured request
  // would succeed if the permission check were accidentally removed.
  await database
    .update(rulesets)
    .set({
      name: ruleset.name,
      version: ruleset.version,
    })
    .where(eq(rulesets.id, ruleset.id));

  const [before] = await database
    .select()
    .from(rulesets)
    .where(eq(rulesets.id, ruleset.id));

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

      const [after] = await database
        .select()
        .from(rulesets)
        .where(eq(rulesets.id, ruleset.id));

      expect(after).toEqual(before);
    });
  }
});
