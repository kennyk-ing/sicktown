import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import {
  bonusOptions,
  rulesets,
  tournamentHistory,
  tournaments,
} from "#/db/schema";
import { authenticate, expect, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

async function openRulesetActions(page: Page) {
  await page.getByRole("button", { name: "Actions", exact: true }).click();

  await expect(
    page.getByRole("menuitem", { name: "Duplicate ruleset" }),
  ).toBeVisible();
}

async function fillRuleset(page: Page, name: string, amount = 0) {
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByLabel("Minimum players").fill("12");
  await page.getByLabel("Player capacity").fill("24");
  await page.getByLabel("Amount ($)").fill(String(amount));
  await page.getByLabel("Starting chips").fill("10000");
}

const freeroll = {
  name: "Freeroll",
  minimumPlayers: 12,
  playerCapacity: 24,
  waitlistCapacity: 0,
  buyInAmount: 0,
  buyInVipContribution: 0,
  buyInChips: 10000,
  rebuyLimit: 0,
};

test.beforeEach(async ({ page, createAccount }) => {
  const account = await createAccount({ role: "admin" });

  await authenticate(page, account);
});

test("shows the not found page for invalid and missing rulesets", async ({
  page,
}) => {
  const notFound = page.getByRole("heading", { name: "Page not found" });

  await page.goto("/rulesets/invalid");
  await expect(notFound).toBeVisible();

  await page.goto(`/rulesets/${randomUUID()}`);
  await expect(notFound).toBeVisible();
});

test("creates a complete ruleset and shows it in the refreshed list", async ({
  page,
}) => {
  await page.goto("/rulesets");
  await expect(page.getByText("No rulesets yet")).toBeVisible();
  await page.getByRole("link", { name: "Create ruleset" }).click();
  await fillRuleset(page, "Regular Season", 50);
  await page.getByLabel("VIP contribution ($)").fill("5");
  await page.getByLabel("Waitlist capacity").fill("6");

  await page.getByRole("button", { name: "Create rebuy" }).click();
  const rebuys = page.getByRole("group", { name: "Rebuys", exact: true });
  await rebuys
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Standard");
  await rebuys.getByLabel("Amount ($)").fill("40");
  await rebuys.getByLabel("Chips").fill("5000");
  await rebuys.getByRole("checkbox", { name: "Unlimited" }).click();
  await rebuys.getByRole("checkbox", { name: "Season limit" }).click();

  await page.getByRole("button", { name: "Create add-on" }).click();
  const addOns = page.getByRole("group", { name: "Add-ons", exact: true });
  await addOns
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Extra Stack");
  await addOns.getByLabel("Amount ($)").fill("10");
  await addOns.getByLabel("Chips").fill("2500");

  await page.getByRole("button", { name: "Create bonus" }).click();
  const bonuses = page.getByRole("group", { name: "Bonuses", exact: true });
  await bonuses
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Early Arrival");
  await bonuses.getByLabel("Chips").fill("500");

  await page.getByRole("button", { name: "Create payout tier" }).click();
  await page.getByRole("button", { name: "Increase paid places" }).click();
  await page.getByLabel("Place 1 (%)").fill("65");
  await page.getByLabel("Place 2 (%)").fill("35");
  await page.getByRole("button", { name: "Create ruleset" }).click();

  await expect(
    page.getByRole("heading", { name: "Regular Season" }),
  ).toBeVisible();
  await expect(page.getByText("10,000", { exact: true })).toBeVisible();
  await expect(page.getByText("Unlimited")).toBeVisible();
  await expect(
    page.getByRole("row", { name: /Standard.*\$40.*5,000.*Counts.*Exempt/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: /Extra Stack.*\$10.*2,500/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: "Early Arrival 500" }),
  ).toBeVisible();
  await expect(page.getByRole("row", { name: "12+ 65% 35%" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Standard" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Extra Stack" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Back to rulesets" }).click();
  const link = page.getByRole("link", { name: /Regular Season/ });
  await expect(link).toContainText("$50");
  await link.click();
  await expect(
    page.getByRole("heading", { name: "Regular Season" }),
  ).toBeVisible();
});

test("recovers from missing payouts and an invalid split without losing input", async ({
  page,
}) => {
  await page.goto("/rulesets/new");
  await fillRuleset(page, "Championship", 30);
  const submit = page.getByRole("button", { name: "Create ruleset" });
  await submit.click();
  const missing = page.getByText(
    "Payout tiers are required when purchases fund the prize pool",
  );
  await expect(missing).toBeVisible();
  await expect(missing).toBeFocused();

  await page.getByRole("button", { name: "Create payout tier" }).click();
  const count = page.getByLabel("Paid places", { exact: true });
  await count.fill("2");
  await count.press("Enter");
  await page.getByLabel("Place 1 (%)").fill("70");
  await page.getByLabel("Place 2 (%)").fill("20");
  await submit.click();
  await expect(page.getByText("Payouts must total 100%")).toBeVisible();

  await page.getByLabel("Place 2 (%)").fill("30");
  await submit.click();
  await expect(
    page.getByRole("heading", { name: "Championship" }),
  ).toBeVisible();
  await expect(page.getByRole("row", { name: "12+ 70% 30%" })).toBeVisible();
});

test("keeps retired names reserved and lets an administrator correct a conflict", async ({
  page,
  database,
}) => {
  await database.insert(rulesets).values({
    ...freeroll,
    lockedAt: new Date(),
    retiredAt: new Date(),
  });
  await page.goto("/rulesets");
  const existing = page.getByRole("link", { name: /Freeroll/ });
  await expect(existing.getByText("Locked")).toBeVisible();
  await expect(existing.getByText("Retired")).toBeVisible();
  await page.getByRole("link", { name: "Create ruleset" }).click();
  await fillRuleset(page, "FREEROLL");
  const submit = page.getByRole("button", { name: "Create ruleset" });
  await submit.click();
  const conflict = page.getByText("A ruleset with this name already exists");
  await expect(conflict).toBeVisible();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toBeFocused();
  await name.fill("Freeroll");
  await expect(conflict).toBeVisible();
  await name.fill("Winter Freeroll");
  await expect(conflict).toBeHidden();
  await submit.click();
  await expect(
    page.getByRole("heading", { name: "Winter Freeroll" }),
  ).toBeVisible();
  await expect(page.getByText("No cash payouts")).toBeVisible();
  await expect(page.getByText("Disabled", { exact: true })).toBeVisible();
});

test("resets the tournament limit only when the last counted rebuy disappears", async ({
  page,
}) => {
  await page.goto("/rulesets/new");

  const add = page.getByRole("button", { name: "Create rebuy" });
  const unlimited = page.getByRole("checkbox", { name: "Unlimited" });
  const limit = page
    .getByLabel("Tournament limit")
    .and(page.locator("input:not([type=checkbox])"));

  const first = page.getByRole("group", {
    name: "Rebuy 1",
    exact: true,
  });

  const second = page.getByRole("group", {
    name: "Rebuy 2",
    exact: true,
  });

  await expect(unlimited).toBeDisabled();

  await add.click();

  await expect(limit).toHaveValue("1");

  await first
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Standard");

  await limit.fill("3");

  await add.click();

  await second
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Royalty");

  await first.getByRole("button", { name: "Remove rebuy 1" }).click();

  await expect(second).toHaveCount(0);

  await expect(
    first.getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("Royalty");

  await expect(limit).toHaveValue("3");

  await unlimited.click();

  await expect(limit).toBeDisabled();

  const counted = first.getByRole("checkbox", {
    name: "Tournament limit",
  });

  await counted.click();

  await expect(unlimited).not.toBeChecked();
  await expect(unlimited).toBeDisabled();
  await expect(limit).toHaveValue("0");

  await counted.click();

  await expect(limit).toBeEnabled();
  await expect(limit).toHaveValue("1");
});

test("requires removal of a blank place and displays both payout ranges", async ({
  page,
}) => {
  await page.goto("/rulesets/new");
  await fillRuleset(page, "Heads Up", 25);
  const minimum = page.getByLabel("Minimum players");
  await minimum.fill("2");
  await page.getByRole("button", { name: "Create payout tier" }).click();
  const increase = page.getByRole("button", { name: "Increase paid places" });
  await increase.click();
  await expect(page.getByLabel("Place 2 (%)")).toBeVisible();

  // The original first place still pays 100%. The new blank place must
  // be filled or explicitly removed before the ruleset can be saved.
  const submit = page.getByRole("button", { name: "Create ruleset" });
  await submit.click();
  await expect(page.getByLabel("Place 2 (%)")).toBeFocused();
  await expect(page.getByText("Enter a number")).toBeVisible();
  await page.getByRole("button", { name: "Decrease paid places" }).click();
  await expect(page.getByLabel("Place 2 (%)")).toHaveCount(0);
  await page.getByRole("button", { name: "Create payout tier" }).click();
  const second = page.getByLabel("Minimum players").last();
  await second.fill("8");
  await submit.click();
  await expect(page.getByRole("row", { name: "2–7 100%" })).toBeVisible();
  await expect(page.getByRole("row", { name: "8+ 100%" })).toBeVisible();
});

test("cancels a valid draft without saving it", async ({ page, database }) => {
  await page.goto("/rulesets/new");
  await fillRuleset(page, "Discard Me");
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByText("No rulesets yet")).toBeVisible();
  expect(await database.select().from(rulesets)).toEqual([]);
});

test("retains the draft after a failed submission and permits a retry", async ({
  page,
  database,
}) => {
  await page.goto("/rulesets/new");
  await fillRuleset(page, "RetryCup");
  // Fail only this submission, before it reaches the server.
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (
      request.method() === "POST" &&
      request.postData()?.includes("RetryCup")
    ) {
      await route.abort("failed");
      return;
    }
    await route.continue();
  });
  const submit = page.getByRole("button", { name: "Create ruleset" });
  await submit.click();
  await expect(
    page.getByText("Unable to create ruleset. Please try again."),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Name", exact: true }),
  ).toHaveValue("RetryCup");
  await page.unroute("**/*");
  await submit.click();
  await expect(page.getByRole("heading", { name: "RetryCup" })).toBeVisible();
  expect(await database.select().from(rulesets)).toHaveLength(1);
});

test("protects ruleset list, detail and creation on the server", async ({
  page,
  request,
  requestFor,
  database,
  createAccount,
}) => {
  await database.insert(rulesets).values(freeroll);
  await page.goto("/rulesets/new");
  await fillRuleset(page, "PrivateCup");
  const creation = waitForServerFunction(
    page,
    "POST",
    (req) => req.postData()?.includes("PrivateCup") === true,
  );
  const detail = waitForServerFunction(page, "GET", async (_, response) => {
    if (!response.ok()) return false;
    const body = await response.text();
    return body.includes("PrivateCup") && !body.includes("Freeroll");
  });
  await page.getByRole("button", { name: "Create ruleset" }).click();
  await expect(page.getByRole("heading", { name: "PrivateCup" })).toBeVisible();
  const [created, found] = await Promise.all([creation, detail]);
  expect(created.ok()).toBe(true);

  const list = waitForServerFunction(page, "GET", async (_, response) => {
    if (!response.ok()) return false;
    const body = await response.text();
    return body.includes("PrivateCup") && body.includes("Freeroll");
  });
  await page.getByRole("link", { name: "Back to rulesets" }).click();
  const listed = await list;
  await expect(page.getByRole("link", { name: /PrivateCup/ })).toBeVisible();

  // Free the original name so a missing permission check would allow a write.
  await database
    .update(rulesets)
    .set({ name: "RenamedCup" })
    .where(eq(rulesets.name, "PrivateCup"));
  const originals = [listed.request(), found.request(), created.request()];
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
          linkedPlayer: { firstName: "Test", lastName: role },
        });
        client = await requestFor(account);
      }
      for (const original of originals) {
        const response = await replayServerFunction(client, original);
        expect(response.status()).toBe(role === "anonymous" ? 401 : 403);
      }
    });
  }
  const names = await database
    .select({ name: rulesets.name })
    .from(rulesets)
    .orderBy(rulesets.name);
  expect(names).toEqual([{ name: "Freeroll" }, { name: "RenamedCup" }]);
});

test("edits a ruleset and displays the saved changes", async ({
  page,
  database,
}) => {
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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

test("prevents editing locked and retired rulesets", async ({
  page,
  database,
}) => {
  for (const status of ["locked", "retired"] as const) {
    await test.step(status, async () => {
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
});

test("preserves a stale draft and displays the conflict within the viewport", async ({
  page,
  context,
  database,
}) => {
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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

test("allows duplication of locked and retired rulesets", async ({
  page,
  database,
}) => {
  for (const status of ["locked", "retired", "both"] as const) {
    await test.step(status, async () => {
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
});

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
  const [source] = await database.insert(rulesets).values(freeroll).returning();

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

test("retires and restores a ruleset through its detail page", async ({
  page,
  database,
}) => {
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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

test("restoring a locked ruleset does not make it editable", async ({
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

  await expect(lockedBadge).toBeVisible();
  await openRulesetActions(page);
  await expect(edit).toHaveCount(0);

  await page.getByRole("menuitem", { name: "Retire ruleset" }).click();

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Retire ruleset" })
    .click();

  await expect(retiredBadge).toBeVisible();
  await expect(lockedBadge).toBeVisible();

  await openRulesetActions(page);
  await page.getByRole("menuitem", { name: "Restore ruleset" }).click();

  await expect(page.getByRole("menu")).toBeHidden();
  await expect(retiredBadge).toHaveCount(0);
  await expect(lockedBadge).toBeVisible();
  await openRulesetActions(page);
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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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

test("deletes an unused ruleset after confirmation", async ({
  page,
  database,
}) => {
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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

test("hides deletion for locked rulesets regardless of retirement", async ({
  page,
  database,
}) => {
  for (const retired of [false, true]) {
    await test.step(retired ? "retired" : "active", async () => {
      const [ruleset] = await database
        .insert(rulesets)
        .values({
          ...freeroll,
          name: retired ? "Retired locked" : "Active locked",
          lockedAt: new Date(),
          retiredAt: retired ? new Date() : null,
        })
        .returning();

      await page.goto(`/rulesets/${ruleset.id}`);

      await expect(
        page.getByRole("heading", { name: ruleset.name }),
      ).toBeVisible();

      await openRulesetActions(page);
      await expect(
        page.getByRole("menuitem", { name: "Delete ruleset" }),
      ).toHaveCount(0);
    });
  }
});

test("rejects deletion when the configuration changes during confirmation", async ({
  page,
  database,
}) => {
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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

test("confirms shared ruleset changes and records the optional reason", async ({
  page,
  database,
}) => {
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();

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
