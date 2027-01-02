import type { Page } from "@playwright/test";
import type { db } from "#/db/index.server";
import { rulesets } from "#/db/schema";
import { expect } from "./fixtures";

export const freeroll = {
  name: "Freeroll",
  minimumPlayers: 12,
  playerCapacity: 24,
  waitlistCapacity: 0,
  buyInAmount: 0,
  buyInVipContribution: 0,
  buyInChips: 10000,
  rebuyLimit: 0,
};

export async function createFreeroll(database: typeof db) {
  const [ruleset] = await database
    .insert(rulesets)
    .values(freeroll)
    .returning();
  return ruleset;
}

export async function openRulesetActions(page: Page) {
  await page.getByRole("button", { name: "Actions", exact: true }).click();

  await expect(
    page.getByRole("menuitem", { name: "Duplicate ruleset" }),
  ).toBeVisible();
}
