import { describe, expect, it } from "vitest";
import {
  addOnOptionInputSchema,
  baseRulesetInputSchema,
  payoutTierInputSchema,
  rebuyOptionInputSchema,
} from "./schemas";

describe("baseRulesetInputSchema", () => {
  const rules = {
    name: "Standard",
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
