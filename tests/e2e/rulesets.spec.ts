import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { rulesets } from "#/db/schema";
import { authenticateAdmin, expect, test } from "./fixtures";
import { freeroll } from "./ruleset-helpers";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

async function fillRuleset(page: Page, name: string, amount = 0) {
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByLabel("Minimum players").fill("12");
  await page.getByLabel("Player capacity").fill("24");
  await page.getByLabel("Amount ($)").fill(String(amount));
  await page.getByLabel("Starting chips").fill("10000");
}

test.beforeEach(authenticateAdmin);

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
