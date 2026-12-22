import { describe, expect, it } from "vitest";
import {
  type DbRulesetInput,
  type DbRulesetRecord,
  toDbRuleset,
  toRuleset,
} from "./mapping.server";
import type { Ruleset } from "./schemas";

const rulesetId = crypto.randomUUID();
const createdAt = new Date("2026-01-01");
const updatedAt = new Date("2026-02-01");

function childFields() {
  return {
    id: crypto.randomUUID(),
    rulesetId,
    createdAt,
    updatedAt,
  };
}

const rebuyFields = childFields();
const addOnFields = childFields();
const bonusFields = childFields();
const tierFields = childFields();

const record: DbRulesetRecord = {
  id: rulesetId,
  name: "Regular",
  description: "Regular season tournament",
  minimumPlayers: 12,
  playerCapacity: 24,
  waitlistCapacity: 6,
  buyInAmount: 50,
  buyInVipContribution: 10,
  buyInChips: 10000,
  rebuyLimit: 1,
  version: 3,
  lockedAt: new Date("2026-03-01"),
  retiredAt: new Date("2026-04-01"),
  createdAt,
  updatedAt,

  rebuyOptions: [
    {
      ...rebuyFields,
      name: "J-buy",
      description: "Exempt from the season limit",
      amount: 60,
      vipContribution: 15,
      chips: 12000,
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: false,
    },
  ],

  addOnOptions: [
    {
      ...addOnFields,
      name: "Double Stack",
      description: null,
      amount: 20,
      vipContribution: 5,
      chips: 5000,
    },
  ],

  bonusOptions: [
    {
      ...bonusFields,
      name: "High Hand",
      chips: 500,
    },
  ],

  payoutTiers: [
    {
      ...tierFields,
      minimumPlayers: 12,
      payoutBasisPoints: [6000, 4000],
    },
  ],
};

const ruleset: Ruleset = {
  id: rulesetId,
  name: "Regular",
  description: "Regular season tournament",
  version: record.version,
  lockedAt: record.lockedAt,
  retiredAt: record.retiredAt,
  createdAt,
  updatedAt,

  playerLimits: {
    min: 12,
    cap: 24,
    waitlist: 6,
  },

  buyIn: {
    amount: 50,
    vipContribution: 10,
    chips: 10000,
  },

  rebuys: {
    limit: 1,
    options: [
      {
        ...rebuyFields,
        name: "J-buy",
        description: "Exempt from the season limit",
        amount: 60,
        vipContribution: 15,
        chips: 12000,
        countsToward: {
          tournament: true,
          season: false,
        },
      },
    ],
  },

  addOns: [
    {
      ...addOnFields,
      name: "Double Stack",
      description: null,
      amount: 20,
      vipContribution: 5,
      chips: 5000,
    },
  ],

  bonuses: [
    {
      ...bonusFields,
      name: "High Hand",
      chips: 500,
    },
  ],

  payoutTiers: [
    {
      ...tierFields,
      minPlayers: 12,
      basisPoints: [6000, 4000],
    },
  ],
};

describe("toRuleset", () => {
  it("maps a database record to the nested ruleset model", () => {
    expect(toRuleset(record)).toStrictEqual(ruleset);
  });
});

describe("toDbRuleset", () => {
  it("maps writable configuration and excludes database-managed fields", () => {
    const expected: DbRulesetInput = {
      name: "Regular",
      description: "Regular season tournament",
      minimumPlayers: 12,
      playerCapacity: 24,
      waitlistCapacity: 6,
      buyInAmount: 50,
      buyInVipContribution: 10,
      buyInChips: 10000,
      rebuyLimit: 1,

      rebuyOptions: [
        {
          name: "J-buy",
          description: "Exempt from the season limit",
          amount: 60,
          vipContribution: 15,
          chips: 12000,
          countsTowardTournamentLimit: true,
          countsTowardSeasonLimit: false,
        },
      ],

      addOnOptions: [
        {
          name: "Double Stack",
          description: null,
          amount: 20,
          vipContribution: 5,
          chips: 5000,
        },
      ],

      bonusOptions: [
        {
          name: "High Hand",
          chips: 500,
        },
      ],

      payoutTiers: [
        {
          minimumPlayers: 12,
          payoutBasisPoints: [6000, 4000],
        },
      ],
    };

    expect(toDbRuleset(ruleset)).toStrictEqual(expected);
  });
});
