import { describe, expect, it } from "vitest";
import {
  addOnOptionInputSchema,
  chipPurchaseSchema,
  payoutTierInputSchema,
  playerLimitsSchema,
  type RulesetInput,
  rebuyOptionInputSchema,
  rebuysInputSchema,
  rulesetInputSchema,
  rulesetSchema,
  updateRulesetSchema,
} from "./schemas";

const purchase = {
  amount: 40,
  vipContribution: 5,
  chips: 10000,
};

const standardRebuy = {
  ...purchase,
  name: "Standard",
  description: null,
  countsToward: {
    tournament: true,
    season: true,
  },
};

const royaltyRebuy = {
  ...purchase,
  name: "Royalty Rebuy",
  description: null,
  countsToward: {
    tournament: false,
    season: false,
  },
};

const ruleset: RulesetInput = {
  name: "Regular",
  description: null,
  playerLimits: {
    min: 12,
    cap: 24,
    waitlist: 6,
  },
  buyIn: purchase,
  rebuys: {
    limit: 1,
    options: [standardRebuy],
  },
  addOns: [
    {
      ...purchase,
      name: "Double Stack",
      description: null,
    },
  ],
  bonuses: [{ name: "High Hand", chips: 500 }],
  payoutTiers: [
    { minPlayers: 12, basisPoints: [6000, 4000] },
    { minPlayers: 16, basisPoints: [5000, 3000, 2000] },
  ],
};

describe("playerLimitsSchema", () => {
  it("allows fixed attendance at the two-player minimum", () => {
    const limits = { min: 2, cap: 2, waitlist: 0 };

    expect(playerLimitsSchema.parse(limits)).toEqual(limits);
  });

  it("rejects minimum attendance below two players", () => {
    const result = playerLimitsSchema.safeParse({
      min: 1,
      cap: 20,
      waitlist: 0,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["min"] }),
    );
  });

  it("rejects capacity below minimum attendance", () => {
    const result = playerLimitsSchema.safeParse({
      min: 12,
      cap: 10,
      waitlist: 0,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["cap"] }),
    );
  });

  it("rejects a negative waitlist capacity", () => {
    const result = playerLimitsSchema.safeParse({
      min: 12,
      cap: 20,
      waitlist: -1,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["waitlist"] }),
    );
  });

  it("checks capacity even when waitlist capacity is missing", () => {
    const result = playerLimitsSchema.safeParse({
      min: 12,
      cap: 10,
      waitlist: null,
    });

    expect(result.error?.issues.map((issue) => issue.path)).toEqual(
      expect.arrayContaining([["cap"], ["waitlist"]]),
    );
  });
});

describe("chipPurchaseSchema", () => {
  it("allows free purchases", () => {
    const freePurchase = {
      amount: 0,
      vipContribution: 0,
      chips: 10000,
    };

    expect(chipPurchaseSchema.parse(freePurchase)).toEqual(freePurchase);
  });

  it("allows the entire purchase to fund the VIP pot", () => {
    const result = chipPurchaseSchema.safeParse({
      ...purchase,
      vipContribution: purchase.amount,
    });

    expect(result.success).toBe(true);
  });

  it("rejects a VIP contribution exceeding the purchase amount", () => {
    const result = chipPurchaseSchema.safeParse({
      ...purchase,
      vipContribution: purchase.amount + 1,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["vipContribution"] }),
    );
  });

  it.each([
    { field: "amount", value: -1 },
    { field: "vipContribution", value: -1 },
    { field: "chips", value: 0 },
  ])("rejects $field of $value", ({ field, value }) => {
    const result = chipPurchaseSchema.safeParse({
      ...purchase,
      [field]: value,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: [field] }),
    );
  });

  it("checks VIP contributions even when the chip amount is missing", () => {
    const result = chipPurchaseSchema.safeParse({
      ...purchase,
      vipContribution: purchase.amount + 1,
      chips: null,
    });

    expect(result.error?.issues.map((issue) => issue.path)).toEqual(
      expect.arrayContaining([["chips"], ["vipContribution"]]),
    );
  });
});

describe("purchase options", () => {
  it("accepts an add-on without rebuy limits", () => {
    const result = addOnOptionInputSchema.safeParse({
      ...purchase,
      name: "Double Stack",
    });

    expect(result.success).toBe(true);
  });

  it.each([
    { name: "Standard", tournament: true, season: true },
    { name: "J-buy", tournament: true, season: false },
    { name: "Royalty Rebuy", tournament: false, season: false },
  ])("preserves which limits apply to $name", ({
    name,
    tournament,
    season,
  }) => {
    const option = {
      ...purchase,
      name,
      countsToward: { tournament, season },
    };

    expect(rebuyOptionInputSchema.parse(option)).toMatchObject(option);
  });

  it("enforces shared purchase validation on rebuys", () => {
    const result = rebuyOptionInputSchema.safeParse({
      ...standardRebuy,
      vipContribution: standardRebuy.amount + 1,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["vipContribution"] }),
    );
  });
});

describe("rebuysInputSchema", () => {
  it("requires an explicit rebuy limit", () => {
    const result = rebuysInputSchema.safeParse({
      options: [standardRebuy],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["limit"] }),
    );
  });

  it.each([1, null])("allows a limit of %j with counted rebuys", (limit) => {
    const rebuys = {
      limit,
      options: [standardRebuy],
    };

    expect(rebuysInputSchema.parse(rebuys)).toEqual(rebuys);
  });

  it("rejects a zero limit with counted rebuys", () => {
    const result = rebuysInputSchema.safeParse({
      limit: 0,
      options: [standardRebuy],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["limit"] }),
    );
  });

  it("allows a zero limit without rebuy options", () => {
    const rebuys = { limit: 0, options: [] };

    expect(rebuysInputSchema.parse(rebuys)).toEqual(rebuys);
  });

  it.each([1, null])("rejects a limit of %j without rebuy options", (limit) => {
    const result = rebuysInputSchema.safeParse({
      limit,
      options: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["limit"] }),
    );
  });

  it("allows a zero limit with only exempt rebuys", () => {
    const rebuys = {
      limit: 0,
      options: [royaltyRebuy],
    };

    expect(rebuysInputSchema.parse(rebuys)).toEqual(rebuys);
  });

  it.each([
    1,
    null,
  ])("rejects a limit of %j with only exempt rebuys", (limit) => {
    const result = rebuysInputSchema.safeParse({
      limit,
      options: [royaltyRebuy],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["limit"] }),
    );
  });

  it("allows a mix of counted and exempt rebuys", () => {
    const rebuys = {
      limit: 1,
      options: [standardRebuy, royaltyRebuy],
    };

    expect(rebuysInputSchema.parse(rebuys)).toEqual(rebuys);
  });

  it("rejects case-insensitive duplicate option names", () => {
    const result = rebuysInputSchema.safeParse({
      limit: 1,
      options: [standardRebuy, { ...standardRebuy, name: "STANDARD" }],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["options", 1, "name"] }),
    );
  });
});

describe("payoutTierInputSchema", () => {
  it("allows a winner-take-all payout", () => {
    const tier = {
      minPlayers: 2,
      basisPoints: [10000],
    };

    expect(payoutTierInputSchema.parse(tier)).toEqual(tier);
  });

  it("allows every player at the minimum attendance to be paid", () => {
    const tier = {
      minPlayers: 3,
      basisPoints: [5000, 3000, 2000],
    };

    expect(payoutTierInputSchema.parse(tier)).toEqual(tier);
  });

  it("rejects more paid places than minimum attendance", () => {
    const result = payoutTierInputSchema.safeParse({
      minPlayers: 2,
      basisPoints: [5000, 3000, 2000],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["basisPoints"] }),
    );
  });

  it.each([
    { total: 9999, shares: [6000, 3999] },
    { total: 10001, shares: [6000, 4001] },
  ])("rejects a payout total of $total basis points", ({ shares }) => {
    const result = payoutTierInputSchema.safeParse({
      minPlayers: 8,
      basisPoints: shares,
    });

    expect(result.success).toBe(false);
  });

  it("rejects a zero share even when payouts total 100%", () => {
    const result = payoutTierInputSchema.safeParse({
      minPlayers: 8,
      basisPoints: [6000, 4000, 0],
    });

    expect(result.success).toBe(false);
  });
});

describe("rulesetInputSchema", () => {
  it("accepts a complete ruleset", () => {
    expect(rulesetInputSchema.parse(ruleset)).toEqual(ruleset);
  });

  it.each([
    "id",
    "lockedAt",
    "retiredAt",
    "createdAt",
    "updatedAt",
  ])("rejects attempts to set %s during creation", (field) => {
    const value = field === "id" ? crypto.randomUUID() : new Date();
    expect(
      rulesetInputSchema.safeParse({ ...ruleset, [field]: value }).success,
    ).toBe(false);
  });

  it("rejects a caller-supplied version during creation", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      version: 1,
    });

    expect(result.success).toBe(false);
  });

  it("does not accept a parent ID on a new option", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      bonuses: [{ ...ruleset.bonuses[0], rulesetId: crypto.randomUUID() }],
    });

    expect(result.success).toBe(false);
  });

  it("accepts the smallest positive payout share", () => {
    const tier = { minPlayers: 2, basisPoints: [9999, 1] };
    expect(payoutTierInputSchema.parse(tier)).toEqual(tier);
  });

  it("rejects a payout tier without a paid place", () => {
    expect(
      payoutTierInputSchema.safeParse({ minPlayers: 2, basisPoints: [] })
        .success,
    ).toBe(false);
  });

  it("defaults an omitted description to null", () => {
    const result = rulesetInputSchema.parse({
      ...ruleset,
      description: undefined,
    });

    expect(result.description).toBeNull();
  });

  it("trims surrounding whitespace", () => {
    const result = rulesetInputSchema.parse({
      ...ruleset,
      name: "  Standard  ",
      description: "  Regular season  ",
    });

    expect(result.name).toBe("Standard");
    expect(result.description).toBe("Regular season");
  });

  it("rejects a blank name", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      name: "   ",
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["name"] }),
    );
  });

  it.each([
    "addOns",
    "bonuses",
  ] as const)("rejects case-insensitive duplicate names in %s", (collection) => {
    const option = ruleset[collection][0];

    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      [collection]: [option, { ...option, name: option.name.toUpperCase() }],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: [collection, 1, "name"] }),
    );
  });

  it("allows identical names across different option collections", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      addOns: [{ ...purchase, name: standardRebuy.name }],
      bonuses: [{ name: standardRebuy.name, chips: 500 }],
    });

    expect(result.success).toBe(true);
  });

  it("rejects duplicate payout tier thresholds", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      payoutTiers: [
        { minPlayers: 12, basisPoints: [6000, 4000] },
        { minPlayers: 12, basisPoints: [5000, 3000, 2000] },
      ],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers", 1, "minPlayers"] }),
    );
  });

  it("allows a payout threshold equal to player capacity", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      payoutTiers: [
        ...ruleset.payoutTiers,
        { minPlayers: 24, basisPoints: [5000, 3000, 2000] },
      ],
    });

    expect(result.success).toBe(true);
  });

  it("rejects payout thresholds exceeding player capacity", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      payoutTiers: [
        ...ruleset.payoutTiers,
        { minPlayers: 25, basisPoints: [5000, 3000, 2000] },
      ],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers", 2, "minPlayers"] }),
    );
  });

  it("rejects payout structures that do not cover minimum attendance", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      playerLimits: { ...ruleset.playerLimits, min: 11 },
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });

  it("reports payout thresholds below minimum attendance against their fields", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      playerLimits: { ...ruleset.playerLimits, min: 13 },
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["payoutTiers", 0, "minPlayers"],
      }),
    );
  });

  it("allows payout tiers in any order", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      payoutTiers: [...ruleset.payoutTiers].reverse(),
    });

    expect(result.success).toBe(true);
  });

  it("requires payout tiers when the buy-in funds the prize pool", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuys: { limit: 0, options: [] },
      addOns: [],
      payoutTiers: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });

  it("requires payout tiers when rebuys fund the prize pool", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyIn: { ...purchase, vipContribution: purchase.amount },
      addOns: [],
      payoutTiers: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });

  it("requires payout tiers when add-ons fund the prize pool", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyIn: { ...purchase, vipContribution: purchase.amount },
      rebuys: { limit: 0, options: [] },
      payoutTiers: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });

  it("allows a satellite with all buy-in money going to the VIP pot", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyIn: { ...purchase, vipContribution: purchase.amount },
      rebuys: { limit: 0, options: [] },
      addOns: [],
      payoutTiers: [],
    });

    expect(result.success).toBe(true);
  });

  it("allows a freeroll without payout tiers", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyIn: { ...purchase, amount: 0, vipContribution: 0 },
      rebuys: { limit: 0, options: [] },
      addOns: [],
      payoutTiers: [],
    });

    expect(result.success).toBe(true);
  });

  it("allows payout tiers without purchase contributions", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyIn: { ...purchase, amount: 0, vipContribution: 0 },
      rebuys: { limit: 0, options: [] },
      addOns: [],
    });

    expect(result.success).toBe(true);
  });
});

describe("updateRulesetSchema", () => {
  const update = {
    ...ruleset,
    id: crypto.randomUUID(),
    version: 3,
  };

  it("accepts a complete ruleset update", () => {
    expect(updateRulesetSchema.parse(update)).toEqual(update);
  });

  it("requires the original ruleset version", () => {
    const result = updateRulesetSchema.safeParse({
      ...update,
      version: undefined,
    });

    expect(result.success).toBe(false);
  });

  it("rejects attempts to change lifecycle fields", () => {
    for (const field of ["lockedAt", "retiredAt"]) {
      const result = updateRulesetSchema.safeParse({
        ...update,
        [field]: new Date(),
      });

      expect(result.success).toBe(false);
    }
  });

  it("enforces payout funding rules during updates", () => {
    const result = updateRulesetSchema.safeParse({
      ...update,
      payoutTiers: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });

  it.each([0, -1])("rejects version %i", (version) => {
    const result = updateRulesetSchema.safeParse({
      ...update,
      version,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["version"] }),
    );
  });
});

describe("rulesetSchema", () => {
  const rulesetId = crypto.randomUUID();

  function childFields() {
    return {
      id: crypto.randomUUID(),
      rulesetId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  const storedRuleset = {
    ...ruleset,
    id: rulesetId,
    version: 1,
    lockedAt: null,
    retiredAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    rebuys: {
      ...ruleset.rebuys,
      options: ruleset.rebuys.options.map((option) => ({
        ...option,
        ...childFields(),
      })),
    },
    addOns: ruleset.addOns.map((option) => ({
      ...option,
      ...childFields(),
    })),
    bonuses: ruleset.bonuses.map((option) => ({
      ...option,
      ...childFields(),
    })),
    payoutTiers: ruleset.payoutTiers.map((tier) => ({
      ...tier,
      ...childFields(),
    })),
  };

  it("accepts a valid stored ruleset", () => {
    expect(rulesetSchema.parse(storedRuleset)).toEqual(storedRuleset);
  });

  it("rejects a rebuy belonging to another ruleset", () => {
    const result = rulesetSchema.safeParse({
      ...storedRuleset,
      rebuys: {
        ...storedRuleset.rebuys,
        options: [
          {
            ...storedRuleset.rebuys.options[0],
            rulesetId: crypto.randomUUID(),
          },
        ],
      },
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["rebuys", "options", 0, "rulesetId"],
      }),
    );
  });

  it.each([
    "addOns",
    "bonuses",
    "payoutTiers",
  ] as const)("rejects %s belonging to another ruleset", (collection) => {
    const result = rulesetSchema.safeParse({
      ...storedRuleset,
      [collection]: storedRuleset[collection].map((child, index) =>
        index === 0 ? { ...child, rulesetId: crypto.randomUUID() } : child,
      ),
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: [collection, 0, "rulesetId"],
      }),
    );
  });

  it("enforces rebuy limit validation on stored records", () => {
    const result = rulesetSchema.safeParse({
      ...storedRuleset,
      rebuys: {
        ...storedRuleset.rebuys,
        limit: 0,
      },
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["rebuys", "limit"] }),
    );
  });

  it("enforces payout funding validation on stored records", () => {
    const result = rulesetSchema.safeParse({
      ...storedRuleset,
      payoutTiers: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });
});

describe("ruleset name lengths", () => {
  function withNames(name: string): RulesetInput {
    return {
      ...ruleset,
      name,
      rebuys: {
        ...ruleset.rebuys,
        options: ruleset.rebuys.options.map((option) => ({
          ...option,
          name,
        })),
      },
      addOns: ruleset.addOns.map((option) => ({
        ...option,
        name,
      })),
      bonuses: ruleset.bonuses.map((option) => ({
        ...option,
        name,
      })),
    };
  }

  it("accepts ruleset and option names of exactly 100 characters", () => {
    const name = "a".repeat(100);
    const input = withNames(name);

    expect(rulesetInputSchema.parse(input)).toEqual(input);
  });

  it("checks name lengths after trimming surrounding whitespace", () => {
    const name = "a".repeat(100);

    expect(rulesetInputSchema.parse(withNames(`  ${name}  `))).toEqual(
      withNames(name),
    );
  });

  it("rejects ruleset and option names longer than 100 characters", () => {
    const result = rulesetInputSchema.safeParse(withNames("a".repeat(101)));

    expect(result.success).toBe(false);

    const paths = result.error?.issues.map((issue) => issue.path);

    expect(paths).toEqual(
      expect.arrayContaining([
        ["name"],
        ["rebuys", "options", 0, "name"],
        ["addOns", 0, "name"],
        ["bonuses", 0, "name"],
      ]),
    );
  });

  it("applies the same name limits when updating a ruleset", () => {
    const result = updateRulesetSchema.safeParse({
      ...withNames("a".repeat(101)),
      id: "01900000-0000-7000-8000-000000000001",
      version: 1,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["name"],
      }),
    );
  });
});
