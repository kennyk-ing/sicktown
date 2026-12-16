import { describe, expect, it } from "vitest";
import {
  addOnTypeSettingsSchema,
  payoutTierSettingsSchema,
  rebuyTypeSettingsSchema,
  rulesetSettingsSchema,
} from "./schemas";

describe("rulesetSettingsSchema", () => {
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
    expect(rulesetSettingsSchema.parse(rules)).toEqual({
      ...rules,
      description: null,
    });
  });

  it("trims surrounding whitespace", () => {
    const result = rulesetSettingsSchema.parse({
      ...rules,
      name: "  Standard  ",
      description: "  Regular season  ",
    });

    expect(result.name).toBe("Standard");
    expect(result.description).toBe("Regular season");
  });

  it("rejects a blank name", () => {
    const result = rulesetSettingsSchema.safeParse({
      ...rules,
      name: "   ",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a VIP contribution exceeding the buy-in", () => {
    const result = rulesetSettingsSchema.safeParse({
      ...rules,
      buyInVipContribution: 51,
    });

    expect(result.success).toBe(false);
  });

  it("allows the entire buy-in to fund the VIP pot", () => {
    const result = rulesetSettingsSchema.safeParse({
      ...rules,
      buyInVipContribution: rules.buyInAmount,
    });

    expect(result.success).toBe(true);
  });

  it.each([
    { capacity: 1, valid: false },
    { capacity: 2, valid: true },
  ])("validates a capacity of $capacity", ({ capacity, valid }) => {
    const result = rulesetSettingsSchema.safeParse({
      ...rules,
      playerCapacity: capacity,
    });

    expect(result.success).toBe(valid);
  });

  it.each([null, 0])("preserves a rebuy limit of %j", (rebuyLimit) => {
    const result = rulesetSettingsSchema.parse({
      ...rules,
      rebuyLimit,
    });

    expect(result.rebuyLimit).toBe(rebuyLimit);
  });

  it("requires an explicit rebuy limit", () => {
    const result = rulesetSettingsSchema.safeParse({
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
    const result = addOnTypeSettingsSchema.safeParse({
      ...purchase,
      name: "Double Stack",
    });

    expect(result.success).toBe(true);
  });

  it.each([
    { name: "Standard", nightly: true, season: true },
    { name: "J-buy", nightly: true, season: false },
    { name: "Royalty Rebuy", nightly: false, season: false },
  ])("preserves $name limit settings", ({ name, nightly, season }) => {
    const rebuy = {
      ...purchase,
      name,
      countsTowardTournamentLimit: nightly,
      countsTowardSeasonLimit: season,
    };

    expect(rebuyTypeSettingsSchema.parse(rebuy)).toMatchObject(rebuy);
  });

  it("rejects a VIP contribution exceeding the rebuy price", () => {
    const result = rebuyTypeSettingsSchema.safeParse({
      ...purchase,
      name: "Standard",
      vipContribution: purchase.amount + 1,
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: true,
    });

    expect(result.success).toBe(false);
  });
});

describe("payoutTierSettingsSchema", () => {
  it("allows a winner-take-all payout", () => {
    const tier = {
      minimumPlayers: 2,
      payoutBasisPoints: [10000],
    };

    expect(payoutTierSettingsSchema.parse(tier)).toEqual(tier);
  });

  it("allows every player at the minimum attendance to be paid", () => {
    const tier = {
      minimumPlayers: 3,
      payoutBasisPoints: [5000, 3000, 2000],
    };

    expect(payoutTierSettingsSchema.parse(tier)).toEqual(tier);
  });

  it("rejects more paid places than minimum attendance", () => {
    const result = payoutTierSettingsSchema.safeParse({
      minimumPlayers: 2,
      payoutBasisPoints: [5000, 3000, 2000],
    });

    expect(result.success).toBe(false);
  });

  it.each([
    { total: 9999, shares: [6000, 3999] },
    { total: 10001, shares: [6000, 4001] },
  ])("rejects a payout total of $total basis points", ({ shares }) => {
    const result = payoutTierSettingsSchema.safeParse({
      minimumPlayers: 8,
      payoutBasisPoints: shares,
    });

    expect(result.success).toBe(false);
  });

  it("rejects a zero share even when payouts total 100%", () => {
    const result = payoutTierSettingsSchema.safeParse({
      minimumPlayers: 8,
      payoutBasisPoints: [6000, 4000, 0],
    });

    expect(result.success).toBe(false);
  });
});
