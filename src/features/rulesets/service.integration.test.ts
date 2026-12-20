import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "#/db/index.server";
import {
  addOnOptions,
  chipBonusOptions,
  payoutTiers,
  rebuyOptions,
  rulesets,
} from "#/db/schema";
import { rulesetSchema } from "./schemas";
import { findRulesetById, listRulesets } from "./service.server";

const baseRuleset = {
  minimumPlayers: 8,
  playerCapacity: 20,
  waitlistCapacity: 0,
  buyInAmount: 50,
  buyInVipContribution: 5,
  buyInChips: 10000,
  rebuyLimit: 0,
};

describe("listRulesets", () => {
  it("returns an empty list when no rulesets exist", async () => {
    expect(await listRulesets()).toEqual([]);
  });

  it("lists available rulesets before retired rulesets, alphabetically within each group", async () => {
    const retiredAt = new Date();

    await db.insert(rulesets).values([
      { ...baseRuleset, name: "Winter" },
      { ...baseRuleset, name: "Summer", retiredAt },
      { ...baseRuleset, name: "autumn" },
      { ...baseRuleset, name: "spring", retiredAt },
    ]);

    const result = await listRulesets();

    expect(result.map((ruleset) => ruleset.name)).toEqual([
      "autumn",
      "Winter",
      "spring",
      "Summer",
    ]);
  });
});

describe("findRulesetById", () => {
  it("returns null for a nonexistent ruleset", async () => {
    expect(await findRulesetById(randomUUID())).toBeNull();
  });

  it("returns empty collections when no options or payout tiers exist", async () => {
    const [ruleset] = await db
      .insert(rulesets)
      .values({
        ...baseRuleset,
        name: "Freeroll",
        buyInAmount: 0,
        buyInVipContribution: 0,
      })
      .returning();

    expect(await findRulesetById(ruleset.id)).toEqual({
      ...ruleset,
      rebuyOptions: [],
      addOnOptions: [],
      chipBonusOptions: [],
      payoutTiers: [],
    });
  });

  it("returns a complete ruleset with ordered options and payout tiers", async () => {
    const [ruleset] = await db
      .insert(rulesets)
      .values({
        ...baseRuleset,
        name: "Regular",
        rebuyLimit: 1,
      })
      .returning();

    const rulesetId = ruleset.id;

    const purchase = {
      rulesetId,
      amount: 40,
      vipContribution: 5,
      chips: 10000,
    };

    await db.insert(rebuyOptions).values([
      {
        ...purchase,
        name: "Standard",
        countsTowardTournamentLimit: true,
        countsTowardSeasonLimit: true,
      },
      {
        ...purchase,
        name: "J-buy",
        countsTowardTournamentLimit: false,
        countsTowardSeasonLimit: false,
      },
    ]);

    await db.insert(addOnOptions).values([
      { ...purchase, name: "Small" },
      { ...purchase, name: "Large" },
    ]);

    await db.insert(chipBonusOptions).values([
      { rulesetId, name: "High Hand", chips: 1000 },
      { rulesetId, name: "Early Arrival", chips: 500 },
    ]);

    await db.insert(payoutTiers).values([
      {
        rulesetId,
        minimumPlayers: 16,
        payoutBasisPoints: [5000, 3000, 2000],
      },
      {
        rulesetId,
        minimumPlayers: 8,
        payoutBasisPoints: [6000, 4000],
      },
    ]);

    const result = rulesetSchema.parse(await findRulesetById(rulesetId));

    expect(result).toMatchObject({
      ...ruleset,
      rebuyOptions: [{ name: "J-buy" }, { name: "Standard" }],
      addOnOptions: [{ name: "Large" }, { name: "Small" }],
      chipBonusOptions: [{ name: "Early Arrival" }, { name: "High Hand" }],
      payoutTiers: [
        { minimumPlayers: 8, payoutBasisPoints: [6000, 4000] },
        { minimumPlayers: 16, payoutBasisPoints: [5000, 3000, 2000] },
      ],
    });
  });
});
