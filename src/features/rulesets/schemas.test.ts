import { describe, expect, it } from "vitest";
import {
  addOnOptionInputSchema,
  baseRulesetInputSchema,
  payoutTierInputSchema,
  rebuyOptionInputSchema,
  rulesetInputSchema,
  rulesetSchema,
} from "./schemas";

describe("baseRulesetInputSchema", () => {
  const rules = {
    name: "Standard",
    minimumPlayers: 2,
    playerCapacity: 20,
    waitlistCapacity: 0,
    buyInAmount: 50,
    buyInVipContribution: 5,
    buyInChips: 10000,
    rebuyLimit: 1,
  };

  it("accepts valid rules and defaults the description to null", () => {
    expect(baseRulesetInputSchema.parse(rules)).toEqual({
      ...rules,
      description: null,
    });
  });

  it("trims surrounding whitespace", () => {
    const result = baseRulesetInputSchema.parse({
      ...rules,
      name: "  Standard  ",
      description: "  Regular season  ",
    });

    expect(result.name).toBe("Standard");
    expect(result.description).toBe("Regular season");
  });

  it("rejects a blank name", () => {
    const result = baseRulesetInputSchema.safeParse({
      ...rules,
      name: "   ",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a VIP contribution exceeding the buy-in", () => {
    const result = baseRulesetInputSchema.safeParse({
      ...rules,
      buyInVipContribution: 51,
    });

    expect(result.success).toBe(false);
  });

  it("allows the entire buy-in to fund the VIP pot", () => {
    const result = baseRulesetInputSchema.safeParse({
      ...rules,
      buyInVipContribution: rules.buyInAmount,
    });

    expect(result.success).toBe(true);
  });

  it.each([
    { capacity: 1, valid: false },
    { capacity: 2, valid: true },
  ])("validates a capacity of $capacity", ({ capacity, valid }) => {
    const result = baseRulesetInputSchema.safeParse({
      ...rules,
      playerCapacity: capacity,
    });

    expect(result.success).toBe(valid);
  });

  it("rejects minimum attendance below two players", () => {
    const result = baseRulesetInputSchema.safeParse({
      ...rules,
      minimumPlayers: 1,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["minimumPlayers"] }),
    );
  });

  it("rejects capacity below minimum attendance", () => {
    const result = baseRulesetInputSchema.safeParse({
      ...rules,
      minimumPlayers: 12,
      playerCapacity: 11,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["playerCapacity"] }),
    );
  });

  it("allows fixed attendance", () => {
    const result = baseRulesetInputSchema.safeParse({
      ...rules,
      minimumPlayers: 10,
      playerCapacity: 10,
    });

    expect(result.success).toBe(true);
  });

  it.each([null, 0])("preserves a rebuy limit of %j", (rebuyLimit) => {
    const result = baseRulesetInputSchema.parse({
      ...rules,
      rebuyLimit,
    });

    expect(result.rebuyLimit).toBe(rebuyLimit);
  });

  it("requires an explicit rebuy limit", () => {
    const result = baseRulesetInputSchema.safeParse({
      ...rules,
      rebuyLimit: undefined,
    });

    expect(result.success).toBe(false);
  });
});

describe("chip purchases", () => {
  const purchase = {
    amount: 20,
    vipContribution: 5,
    chips: 5000,
  };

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
    const rebuyOption = {
      ...purchase,
      name,
      countsTowardTournamentLimit: tournament,
      countsTowardSeasonLimit: season,
    };

    expect(rebuyOptionInputSchema.parse(rebuyOption)).toMatchObject(
      rebuyOption,
    );
  });

  it("rejects a VIP contribution exceeding the rebuy price", () => {
    const result = rebuyOptionInputSchema.safeParse({
      ...purchase,
      name: "Standard",
      vipContribution: purchase.amount + 1,
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: true,
    });

    expect(result.success).toBe(false);
  });
});

describe("payoutTierInputSchema", () => {
  it("allows a winner-take-all payout", () => {
    const tier = {
      minimumPlayers: 2,
      payoutBasisPoints: [10000],
    };

    expect(payoutTierInputSchema.parse(tier)).toEqual(tier);
  });

  it("allows every player at the minimum attendance to be paid", () => {
    const tier = {
      minimumPlayers: 3,
      payoutBasisPoints: [5000, 3000, 2000],
    };

    expect(payoutTierInputSchema.parse(tier)).toEqual(tier);
  });

  it("rejects more paid places than minimum attendance", () => {
    const result = payoutTierInputSchema.safeParse({
      minimumPlayers: 2,
      payoutBasisPoints: [5000, 3000, 2000],
    });

    expect(result.success).toBe(false);
  });

  it.each([
    { total: 9999, shares: [6000, 3999] },
    { total: 10001, shares: [6000, 4001] },
  ])("rejects a payout total of $total basis points", ({ shares }) => {
    const result = payoutTierInputSchema.safeParse({
      minimumPlayers: 8,
      payoutBasisPoints: shares,
    });

    expect(result.success).toBe(false);
  });

  it("rejects a zero share even when payouts total 100%", () => {
    const result = payoutTierInputSchema.safeParse({
      minimumPlayers: 8,
      payoutBasisPoints: [6000, 4000, 0],
    });

    expect(result.success).toBe(false);
  });
});

const ruleset = {
  name: "Standard",
  minimumPlayers: 12,
  playerCapacity: 20,
  waitlistCapacity: 0,
  buyInAmount: 50,
  buyInVipContribution: 5,
  buyInChips: 10000,
  rebuyLimit: 1,
  rebuyOptions: [
    {
      name: "Standard",
      amount: 20,
      vipContribution: 5,
      chips: 5000,
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: true,
    },
  ],
  addOnOptions: [],
  chipBonusOptions: [{ name: "High Hand", chips: 500 }],
  payoutTiers: [
    { minimumPlayers: 12, payoutBasisPoints: [6000, 4000] },
    { minimumPlayers: 16, payoutBasisPoints: [5000, 3000, 2000] },
  ],
};

describe("rulesetInputSchema", () => {
  it("accepts a valid ruleset", () => {
    const result = rulesetInputSchema.safeParse(ruleset);

    expect(result.success).toBe(true);
  });

  it("rejects case-insensitive duplicate rebuy option names", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuyOptions: [
        ...ruleset.rebuyOptions,
        { ...ruleset.rebuyOptions[0], name: "STANDARD" },
      ],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["rebuyOptions", 1, "name"],
      }),
    );
  });

  it("rejects case-insensitive duplicate add-on option names", () => {
    const addOn = {
      name: "Double Stack",
      amount: 10,
      vipContribution: 2,
      chips: 3000,
    };

    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      addOnOptions: [addOn, { ...addOn, name: "DOUBLE STACK" }],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["addOnOptions", 1, "name"],
      }),
    );
  });

  it("rejects case-insensitive duplicate chip bonus option names", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      chipBonusOptions: [
        ...ruleset.chipBonusOptions,
        { name: "HIGH HAND", chips: 1000 },
      ],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["chipBonusOptions", 1, "name"],
      }),
    );
  });

  it("allows identical names across different option collections", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      addOnOptions: [
        { name: "Standard", amount: 10, vipContribution: 2, chips: 3000 },
      ],
      chipBonusOptions: [{ name: "Standard", chips: 500 }],
    });

    expect(result.success).toBe(true);
  });

  it("rejects duplicate payout tier thresholds", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      payoutTiers: [
        { minimumPlayers: 12, payoutBasisPoints: [6000, 4000] },
        { minimumPlayers: 12, payoutBasisPoints: [5000, 3000, 2000] },
      ],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["payoutTiers", 1, "minimumPlayers"],
      }),
    );
  });

  it.each([
    1,
    null,
  ])("accepts a rebuy limit of %j with counted rebuys", (rebuyLimit) => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuyLimit,
    });

    expect(result.success).toBe(true);
  });

  it("rejects a zero limit with counted rebuys", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuyLimit: 0,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["rebuyLimit"] }),
    );
  });

  it("accepts a zero limit without rebuy options", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuyLimit: 0,
      rebuyOptions: [],
    });

    expect(result.success).toBe(true);
  });

  it.each([
    1,
    null,
  ])("rejects a rebuy limit of %j without rebuy options", (rebuyLimit) => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuyLimit,
      rebuyOptions: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["rebuyLimit"] }),
    );
  });

  const royaltyRebuy = {
    name: "Royalty Rebuy",
    amount: 20,
    vipContribution: 5,
    chips: 5000,
    countsTowardTournamentLimit: false,
    countsTowardSeasonLimit: false,
  };

  it("accepts a zero limit with only exempt rebuys", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuyLimit: 0,
      rebuyOptions: [royaltyRebuy],
    });

    expect(result.success).toBe(true);
  });

  it.each([
    1,
    null,
  ])("rejects a rebuy limit of %j with only exempt rebuys", (rebuyLimit) => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuyLimit,
      rebuyOptions: [royaltyRebuy],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["rebuyLimit"] }),
    );
  });

  it("accepts a mix of counted and exempt rebuys", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      rebuyOptions: [...ruleset.rebuyOptions, royaltyRebuy],
    });

    expect(result.success).toBe(true);
  });

  it("accepts a payout threshold equal to player capacity", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      playerCapacity: 16,
    });

    expect(result.success).toBe(true);
  });

  it("rejects payout thresholds exceeding player capacity", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      playerCapacity: 15,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["payoutTiers", 1, "minimumPlayers"],
      }),
    );
  });

  it.each([
    11, 13,
  ])("rejects minimum attendance of %i when the lowest payout threshold is 12", (minimumPlayers) => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      minimumPlayers,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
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
      rebuyLimit: 0,
      rebuyOptions: [],
      payoutTiers: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });

  it("requires payout tiers when rebuys fund the prize pool", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyInVipContribution: ruleset.buyInAmount,
      payoutTiers: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });

  it("requires payout tiers when add-ons fund the prize pool", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyInVipContribution: ruleset.buyInAmount,
      rebuyLimit: 0,
      rebuyOptions: [],
      addOnOptions: [
        { name: "Double Stack", amount: 10, vipContribution: 2, chips: 3000 },
      ],
      payoutTiers: [],
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["payoutTiers"] }),
    );
  });

  it("allows a satellite with all buy-in money going to the VIP pot", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyInVipContribution: ruleset.buyInAmount,
      rebuyLimit: 0,
      rebuyOptions: [],
      payoutTiers: [],
    });

    expect(result.success).toBe(true);
  });

  it("allows a freeroll without payout tiers", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyInAmount: 0,
      buyInVipContribution: 0,
      rebuyLimit: 0,
      rebuyOptions: [],
      payoutTiers: [],
    });

    expect(result.success).toBe(true);
  });

  it("allows payout tiers without purchase contributions", () => {
    const result = rulesetInputSchema.safeParse({
      ...ruleset,
      buyInAmount: 0,
      buyInVipContribution: 0,
      rebuyLimit: 0,
      rebuyOptions: [],
    });

    expect(result.success).toBe(true);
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
    lockedAt: null,
    retiredAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    rebuyOptions: ruleset.rebuyOptions.map((option) => ({
      ...option,
      ...childFields(),
    })),
    addOnOptions: [
      {
        name: "Double Stack",
        amount: 10,
        vipContribution: 2,
        chips: 3000,
        ...childFields(),
      },
    ],
    chipBonusOptions: ruleset.chipBonusOptions.map((option) => ({
      ...option,
      ...childFields(),
    })),
    payoutTiers: ruleset.payoutTiers.map((tier) => ({
      ...tier,
      ...childFields(),
    })),
  };

  it("accepts a valid stored ruleset", () => {
    const result = rulesetSchema.safeParse(storedRuleset);

    expect(result.success).toBe(true);
  });

  it.each([
    "rebuyOptions",
    "addOnOptions",
    "chipBonusOptions",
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

  it("enforces shared ruleset validation on stored records", () => {
    const result = rulesetSchema.safeParse({
      ...storedRuleset,
      rebuyLimit: 0,
    });

    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["rebuyLimit"] }),
    );
  });
});
