import { randomUUID } from "node:crypto";
import { assert, describe, expect, it } from "vitest";
import { db } from "#/db/index.server";
import { rulesets } from "#/db/schema";
import { type RulesetInput, rulesetSchema } from "./schemas";
import { createRuleset, findRulesetById, listRulesets } from "./service.server";

const purchase = {
  description: null,
  amount: 40,
  vipContribution: 5,
  chips: 10000,
};

const regularRuleset: RulesetInput = {
  name: "Regular",
  description: "Regular season tournament",

  playerLimits: {
    min: 8,
    cap: 20,
    waitlist: 0,
  },

  buyIn: {
    amount: 50,
    vipContribution: 5,
    chips: 10000,
  },

  rebuys: {
    limit: 1,
    options: [
      {
        ...purchase,
        name: "Standard",
        countsToward: {
          tournament: true,
          season: true,
        },
      },
      {
        ...purchase,
        name: "J-buy",
        countsToward: {
          tournament: true,
          season: false,
        },
      },
    ],
  },

  addOns: [
    { ...purchase, name: "Small" },
    { ...purchase, name: "Large" },
  ],

  bonuses: [
    { name: "High Hand", chips: 1000 },
    { name: "Early Arrival", chips: 500 },
  ],

  payoutTiers: [
    { minPlayers: 16, basisPoints: [5000, 3000, 2000] },
    { minPlayers: 8, basisPoints: [6000, 4000] },
  ],
};

describe("listRulesets", () => {
  it("returns an empty list when no rulesets exist", async () => {
    expect(await listRulesets()).toEqual([]);
  });

  it("lists available rulesets before retired rulesets, alphabetically within each group", async () => {
    const retiredAt = new Date();

    const baseRuleset = {
      minimumPlayers: 8,
      playerCapacity: 20,
      waitlistCapacity: 0,
      buyInAmount: 50,
      buyInVipContribution: 5,
      buyInChips: 10000,
      rebuyLimit: 0,
    };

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

    expect(result[0].buyIn).toEqual({ amount: 50 });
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
      name: "Freeroll",
      description: null,
      playerLimits: {
        min: 8,
        cap: 20,
        waitlist: 0,
      },
      buyIn: {
        amount: 0,
        vipContribution: 0,
        chips: 10000,
      },
      rebuys: {
        limit: 0,
        options: [],
      },
      addOns: [],
      bonuses: [],
      payoutTiers: [],
    };

    const created = await createRuleset(input);

    assert(created.status === "created");

    expect(await findRulesetById(created.id)).toMatchObject({
      ...input,
      id: created.id,
      version: 1,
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
      rebuys: {
        limit: regularRuleset.rebuys.limit,
        options: [
          regularRuleset.rebuys.options[1],
          regularRuleset.rebuys.options[0],
        ],
      },
      addOns: [regularRuleset.addOns[1], regularRuleset.addOns[0]],
      bonuses: [regularRuleset.bonuses[1], regularRuleset.bonuses[0]],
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

  it("creates only one complete ruleset when two administrators submit the same name", async () => {
    const results = await Promise.all([
      createRuleset(regularRuleset),
      createRuleset({ ...regularRuleset, name: "REGULAR" }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "created",
      "name-taken",
    ]);
    const winner = results.find((result) => result.status === "created");
    assert(winner?.status === "created");
    expect(await listRulesets()).toHaveLength(1);
    const stored = rulesetSchema.parse(await findRulesetById(winner.id));
    expect(stored.rebuys.options).toHaveLength(2);
    expect(stored.addOns).toHaveLength(2);
    expect(stored.bonuses).toHaveLength(2);
    expect(stored.payoutTiers).toHaveLength(2);
  });

  it("keeps identically named options and distinct limits isolated across rulesets", async () => {
    const first = await createRuleset(regularRuleset);
    const second = await createRuleset({
      ...regularRuleset,
      name: "Special",
      rebuys: { ...regularRuleset.rebuys, limit: null },
      bonuses: [{ name: "High Hand", chips: 2500 }],
    });
    assert(first.status === "created" && second.status === "created");
    const regular = rulesetSchema.parse(await findRulesetById(first.id));
    const special = rulesetSchema.parse(await findRulesetById(second.id));

    expect(regular.rebuys.limit).toBe(1);
    expect(special.rebuys.limit).toBeNull();
    expect(regular.bonuses).toContainEqual(
      expect.objectContaining({ name: "High Hand", chips: 1000 }),
    );
    expect(special.bonuses).toEqual([
      expect.objectContaining({ name: "High Hand", chips: 2500 }),
    ]);
  });

  it("does not mistake duplicate option names for a duplicate ruleset name", async () => {
    await expect(
      createRuleset({
        ...regularRuleset,
        bonuses: [
          { name: "High Hand", chips: 1000 },
          { name: "High Hand", chips: 500 },
        ],
      }),
    ).rejects.toMatchObject({
      cause: {
        code: "23505",
        constraint: "bonus_options_ruleset_id_name_lower_unique",
      },
    });
  });

  it("rolls back the entire ruleset when a child insertion fails", async () => {
    // Invalid payouts fail after the other collections have been inserted.
    await expect(
      createRuleset({
        ...regularRuleset,
        payoutTiers: [{ minPlayers: 8, basisPoints: [6000, 3000] }],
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
