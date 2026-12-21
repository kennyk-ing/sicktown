import { randomUUID } from "node:crypto";
import { assert, describe, expect, it } from "vitest";
import { db } from "#/db/index.server";
import { rulesets } from "#/db/schema";
import { type RulesetInput, rulesetSchema } from "./schemas";
import { createRuleset, findRulesetById, listRulesets } from "./service.server";

const baseRuleset = {
  minimumPlayers: 8,
  playerCapacity: 20,
  waitlistCapacity: 0,
  buyInAmount: 50,
  buyInVipContribution: 5,
  buyInChips: 10000,
  rebuyLimit: 0,
};

const purchase = {
  description: null,
  amount: 40,
  vipContribution: 5,
  chips: 10000,
};

const regularRuleset: RulesetInput = {
  ...baseRuleset,
  name: "Regular",
  description: "Regular season tournament",
  rebuyLimit: 1,
  rebuyOptions: [
    {
      ...purchase,
      name: "Standard",
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: true,
    },
    {
      ...purchase,
      name: "J-buy",
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: false,
    },
  ],
  addOnOptions: [
    { ...purchase, name: "Small" },
    { ...purchase, name: "Large" },
  ],
  chipBonusOptions: [
    { name: "High Hand", chips: 1000 },
    { name: "Early Arrival", chips: 500 },
  ],
  payoutTiers: [
    { minimumPlayers: 16, payoutBasisPoints: [5000, 3000, 2000] },
    { minimumPlayers: 8, payoutBasisPoints: [6000, 4000] },
  ],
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
});

describe("createRuleset", () => {
  it("creates a ruleset without options or payout tiers", async () => {
    const input: RulesetInput = {
      ...baseRuleset,
      name: "Freeroll",
      description: null,
      buyInAmount: 0,
      buyInVipContribution: 0,
      rebuyOptions: [],
      addOnOptions: [],
      chipBonusOptions: [],
      payoutTiers: [],
    };

    const created = await createRuleset(input);

    assert(created.status === "created");

    expect(await findRulesetById(created.id)).toMatchObject({
      ...input,
      id: created.id,
      lockedAt: null,
      retiredAt: null,
    });
  });

  it("creates a complete ruleset and retrieves its ordered collections", async () => {
    const created = await createRuleset(regularRuleset);

    assert(created.status === "created");

    const result = rulesetSchema.parse(await findRulesetById(created.id));

    expect(result).toMatchObject({
      ...regularRuleset,
      id: created.id,
      lockedAt: null,
      retiredAt: null,
      rebuyOptions: [
        regularRuleset.rebuyOptions[1],
        regularRuleset.rebuyOptions[0],
      ],
      addOnOptions: [
        regularRuleset.addOnOptions[1],
        regularRuleset.addOnOptions[0],
      ],
      chipBonusOptions: [
        regularRuleset.chipBonusOptions[1],
        regularRuleset.chipBonusOptions[0],
      ],
      payoutTiers: [
        regularRuleset.payoutTiers[1],
        regularRuleset.payoutTiers[0],
      ],
    });
  });

  it("returns name-taken for a case-insensitive duplicate name", async () => {
    await createRuleset(regularRuleset);

    const result = await createRuleset({
      ...regularRuleset,
      name: "REGULAR",
    });

    expect(result).toEqual({ status: "name-taken" });
    expect(await listRulesets()).toHaveLength(1);
  });

  it("does not mistake duplicate option names for a duplicate ruleset name", async () => {
    await expect(
      createRuleset({
        ...regularRuleset,
        chipBonusOptions: [
          { name: "High Hand", chips: 1000 },
          { name: "High Hand", chips: 500 },
        ],
      }),
    ).rejects.toMatchObject({
      cause: {
        code: "23505",
        constraint: "chip_bonus_options_ruleset_id_name_lower_unique",
      },
    });
  });

  it("rolls back the entire ruleset when a child insertion fails", async () => {
    // Invalid payouts fail after the other collections have been inserted.
    await expect(
      createRuleset({
        ...regularRuleset,
        payoutTiers: [{ minimumPlayers: 8, payoutBasisPoints: [6000, 3000] }],
      }),
    ).rejects.toMatchObject({
      cause: {
        code: "23514",
        constraint: "payout_tiers_total",
      },
    });

    expect(await db.select().from(rulesets)).toHaveLength(0);
  });
});
