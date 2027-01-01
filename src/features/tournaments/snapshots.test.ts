import { describe, expect, it } from "vitest";
import type { RulesetInput } from "#/features/rulesets/schemas";
import {
  createTournamentSnapshot,
  toStandaloneRuleset,
  tournamentSnapshotSchema,
} from "./snapshots";

const tournament = {
  name: "Winter Tournament",
  description: "Bring snacks.",
  scheduledAt: new Date("2027-01-17T02:00:00Z"),
};

const ruleset: RulesetInput = {
  name: "Regular Season",
  description: "Standard tournament rules",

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
        name: "Standard",
        description: null,
        amount: 40,
        vipContribution: 5,
        chips: 10000,
        countsToward: {
          tournament: true,
          season: true,
        },
      },
      {
        name: "Royalty Rebuy",
        description: null,
        amount: 80,
        vipContribution: 20,
        chips: 10000,
        countsToward: {
          tournament: false,
          season: false,
        },
      },
    ],
  },

  addOns: [
    {
      name: "Standard",
      description: null,
      amount: 20,
      vipContribution: 5,
      chips: 5000,
    },
  ],

  bonuses: [
    {
      name: "Early Arrival",
      chips: 500,
    },
  ],

  payoutTiers: [
    {
      minPlayers: 12,
      basisPoints: [6000, 4000],
    },
  ],
};

describe("standalone rulesets", () => {
  it("preserves purchase amounts without VIP contributions", () => {
    const result = toStandaloneRuleset(ruleset);

    expect(result.buyIn).toStrictEqual({
      amount: 50,
      chips: 10000,
    });

    expect(result.rebuys.options[0]).toStrictEqual({
      name: "Standard",
      description: null,
      amount: 40,
      chips: 10000,
      countsToward: {
        tournament: true,
      },
    });

    expect(result.addOns[0]).toStrictEqual({
      name: "Standard",
      description: null,
      amount: 20,
      chips: 5000,
    });
  });

  it("preserves exempt rebuys without season limits", () => {
    const result = toStandaloneRuleset(ruleset);

    expect(result.rebuys.limit).toBe(1);
    expect(result.rebuys.options[1].countsToward).toStrictEqual({
      tournament: false,
    });
  });

  it("preserves unlimited rebuys", () => {
    const result = toStandaloneRuleset({
      ...ruleset,
      rebuys: {
        ...ruleset.rebuys,
        limit: null,
      },
    });

    expect(result.rebuys.limit).toBeNull();
  });

  it("preserves player limits, bonuses and payout tiers", () => {
    const result = toStandaloneRuleset(ruleset);

    expect(result.playerLimits).toEqual(ruleset.playerLimits);
    expect(result.bonuses).toEqual(ruleset.bonuses);
    expect(result.payoutTiers).toEqual(ruleset.payoutTiers);
  });

  it("does not modify the assigned ruleset", () => {
    const original = structuredClone(ruleset);

    toStandaloneRuleset(ruleset);

    expect(ruleset).toEqual(original);
  });

  it("excludes database and administrative metadata", () => {
    const storedRuleset = {
      ...ruleset,
      id: "ruleset-id",
      version: 3,
      lockedAt: new Date(),
      retiredAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      bonuses: [
        {
          ...ruleset.bonuses[0],
          id: "bonus-id",
          rulesetId: "ruleset-id",
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    };

    expect(toStandaloneRuleset(storedRuleset)).toStrictEqual(
      toStandaloneRuleset(ruleset),
    );
  });

  it("produces the same configuration when only VIP contributions change", () => {
    const changed = {
      ...ruleset,
      buyIn: {
        ...ruleset.buyIn,
        vipContribution: 20,
      },
    };

    expect(toStandaloneRuleset(changed)).toEqual(toStandaloneRuleset(ruleset));
  });
});

describe("tournament snapshots", () => {
  it("captures a versioned tournament configuration", () => {
    const snapshot = createTournamentSnapshot(tournament, ruleset);

    expect(snapshot).toStrictEqual({
      schemaVersion: 1,
      name: "Winter Tournament",
      description: "Bring snacks.",
      scheduledAt: "2027-01-17T02:00:00.000Z",
      ruleset: toStandaloneRuleset(ruleset),
    });
  });

  it("allows unnamed tournaments without descriptions", () => {
    const snapshot = createTournamentSnapshot(
      {
        ...tournament,
        name: null,
        description: null,
      },
      ruleset,
    );

    expect(snapshot.name).toBeNull();
    expect(snapshot.description).toBeNull();
  });

  it("preserves the snapshot when the original configuration changes", () => {
    const original = structuredClone(ruleset);
    const snapshot = createTournamentSnapshot(tournament, original);

    original.buyIn.amount = 100;
    original.playerLimits.cap = 30;
    original.rebuys.options[0].chips = 20000;
    original.payoutTiers[0].basisPoints[0] = 7000;

    expect(snapshot.ruleset.buyIn.amount).toBe(50);
    expect(snapshot.ruleset.playerLimits.cap).toBe(24);
    expect(snapshot.ruleset.rebuys.options[0].chips).toBe(10000);
    expect(snapshot.ruleset.payoutTiers[0].basisPoints).toEqual([6000, 4000]);
  });

  it("survives JSON serialization and validation", () => {
    const snapshot = createTournamentSnapshot(tournament, ruleset);
    const stored = JSON.parse(JSON.stringify(snapshot));

    expect(tournamentSnapshotSchema.parse(stored)).toStrictEqual(snapshot);
  });

  it("rejects unsupported snapshot versions", () => {
    const snapshot = createTournamentSnapshot(tournament, ruleset);

    expect(
      tournamentSnapshotSchema.safeParse({
        ...snapshot,
        schemaVersion: 2,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected administrative fields", () => {
    const snapshot = createTournamentSnapshot(tournament, ruleset);

    expect(
      tournamentSnapshotSchema.safeParse({
        ...snapshot,
        ruleset: {
          ...snapshot.ruleset,
          lockedAt: null,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects incomplete historical configurations", () => {
    const snapshot = createTournamentSnapshot(tournament, ruleset);

    expect(
      tournamentSnapshotSchema.safeParse({
        ...snapshot,
        ruleset: {
          ...snapshot.ruleset,
          buyIn: undefined,
        },
      }).success,
    ).toBe(false);
  });
});
