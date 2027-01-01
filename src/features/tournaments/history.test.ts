import { describe, expect, it } from "vitest";
import { compareTournamentSnapshots } from "./history";
import type { TournamentSnapshot } from "./snapshots";

const original: TournamentSnapshot = {
  schemaVersion: 1,
  name: "Winter Tournament",
  description: null,
  scheduledAt: "2027-01-17T02:00:00.000Z",

  ruleset: {
    name: "Regular Season",
    description: null,

    playerLimits: {
      min: 12,
      cap: 28,
      waitlist: 4,
    },

    buyIn: {
      amount: 50,
      chips: 10000,
    },

    rebuys: {
      limit: 1,
      options: [
        {
          name: "Standard",
          description: null,
          amount: 40,
          chips: 10000,
          countsToward: { tournament: true },
        },
        {
          name: "Royalty Rebuy",
          description: null,
          amount: 80,
          chips: 10000,
          countsToward: { tournament: false },
        },
      ],
    },

    addOns: [
      {
        name: "Standard",
        description: null,
        amount: 20,
        chips: 5000,
      },
    ],

    bonuses: [
      { name: "Early Arrival", chips: 500 },
      { name: "High Hand", chips: 1000 },
    ],

    payoutTiers: [
      { minPlayers: 12, basisPoints: [6000, 4000] },
      { minPlayers: 20, basisPoints: [5000, 3000, 2000] },
    ],
  },
};

describe("tournament history comparisons", () => {
  it("returns no changes for identical configurations", () => {
    expect(
      compareTournamentSnapshots(original, structuredClone(original)),
    ).toEqual([]);
  });

  it("reports tournament name and description changes", () => {
    const current = structuredClone(original);

    current.name = "Spring Tournament";
    current.description = "Bring snacks.";

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Tournament name",
        previous: "Winter Tournament",
        current: "Spring Tournament",
      },
      {
        label: "Tournament description",
        previous: null,
        current: "Bring snacks.",
      },
    ]);
  });

  it("reports removed optional information", () => {
    const current = structuredClone(original);

    current.name = null;

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Tournament name",
        previous: "Winter Tournament",
        current: null,
      },
    ]);
  });

  it("displays schedule changes in Pacific time", () => {
    const current = structuredClone(original);

    current.scheduledAt = "2027-01-24T02:00:00.000Z";

    const changes = compareTournamentSnapshots(original, current);

    expect(changes).toHaveLength(1);
    expect(changes[0].label).toBe("Scheduled time");
    expect(changes[0].previous).toContain("Sat, Jan 16, 2027");
    expect(changes[0].current).toContain("Sat, Jan 23, 2027");
    expect(changes[0].previous).not.toMatch(/PST|PDT|GMT/);
    expect(changes[0].current).not.toMatch(/PST|PDT|GMT/);
  });

  it("distinguishes repeated local times when daylight saving ends", () => {
    const previous = structuredClone(original);
    const current = structuredClone(original);

    previous.scheduledAt = "2027-11-07T08:30:00.000Z";
    current.scheduledAt = "2027-11-07T09:30:00.000Z";

    const changes = compareTournamentSnapshots(previous, current);

    expect(changes).toHaveLength(1);
    expect(changes[0].label).toBe("Scheduled time");
    expect(changes[0].previous).toContain("PDT");
    expect(changes[0].current).toContain("PST");
  });

  it("preserves historical schedule changes smaller than a minute", () => {
    const current = structuredClone(original);

    current.scheduledAt = "2027-01-17T02:00:30.000Z";

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Scheduled time",
        previous: original.scheduledAt,
        current: current.scheduledAt,
      },
    ]);
  });

  it("reports changes to the assigned ruleset", () => {
    const current = structuredClone(original);

    current.ruleset.name = "Freezeout";
    current.ruleset.description = "No rebuys allowed";

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Ruleset",
        previous: "Regular Season",
        current: "Freezeout",
      },
      {
        label: "Ruleset description",
        previous: null,
        current: "No rebuys allowed",
      },
    ]);
  });

  it("reports individual attendance changes", () => {
    const current = structuredClone(original);

    current.ruleset.playerLimits = {
      min: 10,
      cap: 32,
      waitlist: 0,
    };

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Minimum players",
        previous: "12",
        current: "10",
      },
      {
        label: "Player capacity",
        previous: "28",
        current: "32",
      },
      {
        label: "Waitlist capacity",
        previous: "4",
        current: "Disabled",
      },
    ]);
  });

  it("reports buy-in and starting chip changes separately", () => {
    const current = structuredClone(original);

    current.ruleset.buyIn = {
      amount: 75,
      chips: 15000,
    };

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Buy-in",
        previous: "$50",
        current: "$75",
      },
      {
        label: "Starting chips",
        previous: "10,000 chips",
        current: "15,000 chips",
      },
    ]);
  });

  it("distinguishes unlimited rebuys from a numeric limit", () => {
    const current = structuredClone(original);

    current.ruleset.rebuys.limit = null;

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Rebuy limit",
        previous: "1",
        current: "Unlimited",
      },
    ]);
  });

  it("groups changes to an existing rebuy", () => {
    const current = structuredClone(original);
    const rebuy = current.ruleset.rebuys.options[0];

    rebuy.amount = 60;
    rebuy.chips = 15000;
    rebuy.countsToward.tournament = false;

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Rebuy — Standard",
        previous: "$40 for 10,000 chips · Counts toward limit",
        current: "$60 for 15,000 chips · Exempt from limit",
      },
    ]);
  });

  it("reports a removed rebuy", () => {
    const current = structuredClone(original);

    current.ruleset.rebuys.options.pop();

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Rebuy — Royalty Rebuy",
        previous: "$80 for 10,000 chips · Exempt from limit",
        current: null,
      },
    ]);
  });

  it("reports an added purchase option", () => {
    const current = structuredClone(original);

    current.ruleset.addOns.push({
      name: "Double Stack",
      description: null,
      amount: 40,
      chips: 10000,
    });

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Add-on — Double Stack",
        previous: null,
        current: "$40 for 10,000 chips",
      },
    ]);
  });

  it("reports changes to purchase descriptions", () => {
    const current = structuredClone(original);

    current.ruleset.addOns[0].description = "Available at first break";

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Add-on — Standard",
        previous: "$20 for 5,000 chips",
        current: "$20 for 5,000 chips — Available at first break",
      },
    ]);
  });

  it("reports added, removed and modified bonuses", () => {
    const current = structuredClone(original);

    current.ruleset.bonuses = [
      { name: "Early Arrival", chips: 750 },
      { name: "First Elimination", chips: 1000 },
    ];

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Bonus — Early Arrival",
        previous: "500 chips",
        current: "750 chips",
      },
      {
        label: "Bonus — High Hand",
        previous: "1,000 chips",
        current: null,
      },
      {
        label: "Bonus — First Elimination",
        previous: null,
        current: "1,000 chips",
      },
    ]);
  });

  it("ignores option and payout tier ordering", () => {
    const current = structuredClone(original);

    current.ruleset.rebuys.options.reverse();
    current.ruleset.bonuses.reverse();
    current.ruleset.payoutTiers.reverse();

    expect(compareTournamentSnapshots(original, current)).toEqual([]);
  });

  it("preserves finishing order in payout comparisons", () => {
    const current = structuredClone(original);

    current.ruleset.payoutTiers[0].basisPoints = [4000, 6000];

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Payouts at 12–19 players",
        previous: "60% / 40%",
        current: "40% / 60%",
      },
    ]);
  });

  it("preserves fractional payout percentages", () => {
    const current = structuredClone(original);

    current.ruleset.payoutTiers[1].basisPoints = [4750, 3025, 2225];

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Payouts at 20+ players",
        previous: "50% / 30% / 20%",
        current: "47.5% / 30.25% / 22.25%",
      },
    ]);
  });

  it("reports only the attendance range affected by a moved threshold", () => {
    const current = structuredClone(original);

    current.ruleset.payoutTiers[1].minPlayers = 24;

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Payouts at 20–23 players",
        previous: "50% / 30% / 20%",
        current: "60% / 40%",
      },
    ]);
  });

  it("reports a payout change affecting a single attendance count", () => {
    const current = structuredClone(original);

    current.ruleset.payoutTiers[1].minPlayers = 19;

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Payouts at 19 players",
        previous: "60% / 40%",
        current: "50% / 30% / 20%",
      },
    ]);
  });

  it("reports the previous tier taking effect when a tier is removed", () => {
    const current = structuredClone(original);

    current.ruleset.payoutTiers.pop();

    expect(compareTournamentSnapshots(original, current)).toEqual([
      {
        label: "Payouts at 20+ players",
        previous: "50% / 30% / 20%",
        current: "60% / 40%",
      },
    ]);
  });

  it("ignores additional thresholds that do not change payouts", () => {
    const current = structuredClone(original);

    current.ruleset.payoutTiers.push({
      minPlayers: 24,
      basisPoints: [5000, 3000, 2000],
    });

    expect(compareTournamentSnapshots(original, current)).toEqual([]);
  });
});
