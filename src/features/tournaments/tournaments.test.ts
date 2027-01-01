import { describe, expect, it } from "vitest";
import type { TournamentStatus } from "#/db/schema";
import type { RulesetInput } from "#/features/rulesets/schemas";
import {
  canDeleteTournament,
  canEditTournament,
  getNextTournamentStatus,
  isStandaloneRulesetEligible,
  isTournamentVisible,
} from "./lifecycle";
import { getSchedulingWarnings, isSameLeagueDay } from "./scheduling";
import {
  cancelTournamentSchema,
  createTournamentSchema,
  deleteTournamentSchema,
  postponeTournamentSchema,
  publicationRequirementsSchema,
  publishTournamentSchema,
  rescheduleTournamentSchema,
  type TournamentAction,
  tournamentActionSchema,
  updateTournamentSchema,
} from "./schemas";

const id = "01940000-0000-7000-8000-000000000001";
const rulesetId = "01940000-0000-7000-8000-000000000002";
const scheduledAt = new Date("2027-01-17T02:00:00Z");

const tournament = {
  id,
  version: 1,
  name: "Winter Tournament",
  description: null,
  scheduledAt,
  rulesetId,
};

describe("tournament schedule precision", () => {
  it.each([
    "2027-01-17T02:00:30.000Z",
    "2027-01-17T02:00:00.500Z",
  ])("rejects sub-minute schedule values of %s", (value) => {
    const scheduledAt = new Date(value);

    expect(createTournamentSchema.safeParse({ scheduledAt }).success).toBe(
      false,
    );

    expect(
      updateTournamentSchema.safeParse({
        ...tournament,
        scheduledAt,
      }).success,
    ).toBe(false);

    expect(
      publicationRequirementsSchema.safeParse({
        scheduledAt,
        rulesetId,
      }).success,
    ).toBe(false);

    expect(
      tournamentActionSchema.safeParse({
        id,
        version: 1,
        action: "reschedule",
        scheduledAt,
      }).success,
    ).toBe(false);
  });
});

describe("tournament creation", () => {
  it("allows an empty draft", () => {
    expect(createTournamentSchema.parse({})).toEqual({
      name: null,
      description: null,
      scheduledAt: null,
      rulesetId: null,
    });
  });

  it("allows a tentative schedule without a ruleset", () => {
    expect(createTournamentSchema.parse({ scheduledAt })).toMatchObject({
      scheduledAt,
      rulesetId: null,
    });
  });

  it("trims names and descriptions", () => {
    expect(
      createTournamentSchema.parse({
        name: "  Winter Tournament  ",
        description: "  Bring snacks.  ",
      }),
    ).toMatchObject({
      name: "Winter Tournament",
      description: "Bring snacks.",
    });
  });

  it("normalizes blank text to null", () => {
    expect(
      createTournamentSchema.parse({
        name: " \t ",
        description: "\n ",
      }),
    ).toMatchObject({
      name: null,
      description: null,
    });
  });

  it("rejects names longer than 100 characters", () => {
    expect(
      createTournamentSchema.safeParse({ name: "a".repeat(101) }).success,
    ).toBe(false);
  });

  it("prevents setting a status during creation", () => {
    expect(
      createTournamentSchema.safeParse({ status: "scheduled" }).success,
    ).toBe(false);
  });
});

describe("tournament editing", () => {
  it("allows clearing editable fields", () => {
    const result = updateTournamentSchema.parse({
      ...tournament,
      name: "",
      scheduledAt: null,
      rulesetId: null,
    });

    expect(result).toMatchObject({
      name: null,
      scheduledAt: null,
      rulesetId: null,
    });
  });

  it("requires explicit values for editable fields", () => {
    expect(
      updateTournamentSchema.safeParse({
        id,
        version: 1,
        name: "Updated",
      }).success,
    ).toBe(false);
  });

  it("prevents changing status through an ordinary edit", () => {
    expect(
      updateTournamentSchema.safeParse({
        ...tournament,
        status: "cancelled",
      }).success,
    ).toBe(false);
  });

  it("requires the version originally loaded", () => {
    expect(
      updateTournamentSchema.safeParse({
        ...tournament,
        version: undefined,
      }).success,
    ).toBe(false);
  });
});

describe("publication requirements", () => {
  it("allows publication without a name or description", () => {
    expect(
      publicationRequirementsSchema.safeParse({
        ...tournament,
        name: null,
        description: null,
      }).success,
    ).toBe(true);
  });

  it("requires a scheduled date and time", () => {
    expect(
      publicationRequirementsSchema.safeParse({
        ...tournament,
        scheduledAt: null,
      }).success,
    ).toBe(false);
  });

  it("requires an assigned ruleset", () => {
    expect(
      publicationRequirementsSchema.safeParse({
        ...tournament,
        rulesetId: null,
      }).success,
    ).toBe(false);
  });

  it("allows a past date subject to confirmation", () => {
    expect(
      publicationRequirementsSchema.safeParse({
        ...tournament,
        scheduledAt: new Date("2020-01-01T00:00:00Z"),
      }).success,
    ).toBe(true);
  });
});

describe("tournament actions", () => {
  const action = { id, version: 1 };

  it("accepts an optional reason and trims it", () => {
    expect(
      tournamentActionSchema.parse({
        ...action,
        action: "postpone",
        reason: "  Snowstorm  ",
      }),
    ).toMatchObject({ reason: "Snowstorm" });
  });

  it("normalizes a blank reason to null", () => {
    expect(
      tournamentActionSchema.parse({
        ...action,
        action: "cancel",
        reason: "   ",
      }),
    ).toMatchObject({ reason: null });
  });

  it("rejects reasons longer than 500 characters", () => {
    expect(
      tournamentActionSchema.safeParse({
        ...action,
        action: "cancel",
        reason: "a".repeat(501),
      }).success,
    ).toBe(false);
  });

  it("requires a schedule when rescheduling", () => {
    expect(
      tournamentActionSchema.safeParse({
        ...action,
        action: "reschedule",
      }).success,
    ).toBe(false);
  });

  it("accepts a new schedule when rescheduling", () => {
    expect(
      tournamentActionSchema.safeParse({
        ...action,
        action: "reschedule",
        scheduledAt,
      }).success,
    ).toBe(true);
  });

  it("prevents changing the schedule during postponement", () => {
    expect(
      tournamentActionSchema.safeParse({
        ...action,
        action: "postpone",
        scheduledAt,
      }).success,
    ).toBe(false);
  });

  it("requires a version when deleting a tournament", () => {
    expect(deleteTournamentSchema.safeParse({ id }).success).toBe(false);
  });
});

describe("tournament lifecycle", () => {
  const transitions: [TournamentStatus, TournamentAction, TournamentStatus][] =
    [
      ["draft", "publish", "scheduled"],
      ["scheduled", "postpone", "postponed"],
      ["scheduled", "cancel", "cancelled"],
      ["postponed", "reschedule", "scheduled"],
      ["postponed", "cancel", "cancelled"],
    ];

  it.each(
    transitions,
  )("allows %s to %s and become %s", (status, action, expected) => {
    expect(getNextTournamentStatus(status, action)).toBe(expected);
  });

  const invalidTransitions: [TournamentStatus, TournamentAction][] = [
    ["draft", "postpone"],
    ["draft", "cancel"],
    ["draft", "reschedule"],
    ["scheduled", "publish"],
    ["scheduled", "reschedule"],
    ["postponed", "publish"],
    ["postponed", "postpone"],
    ["cancelled", "publish"],
    ["cancelled", "postpone"],
    ["cancelled", "reschedule"],
    ["cancelled", "cancel"],
  ];

  it.each(
    invalidTransitions,
  )("prevents %s from performing %s", (status, action) => {
    expect(getNextTournamentStatus(status, action)).toBeNull();
  });

  const policies: [TournamentStatus, boolean, boolean, boolean][] = [
    ["draft", true, true, false],
    ["scheduled", true, false, true],
    ["postponed", true, false, true],
    ["cancelled", false, true, true],
  ];

  it.each(
    policies,
  )("applies editing, deletion and visibility rules to %s", (status, editable, deletable, visible) => {
    expect(canEditTournament(status)).toBe(editable);
    expect(canDeleteTournament(status)).toBe(deletable);
    expect(isTournamentVisible(status)).toBe(visible);
  });
});

describe("standalone ruleset eligibility", () => {
  const ruleset: RulesetInput = {
    name: "Freeroll",
    description: null,
    playerLimits: { min: 8, cap: 20, waitlist: 0 },
    buyIn: { amount: 0, vipContribution: 0, chips: 10000 },
    rebuys: { limit: 0, options: [] },
    addOns: [],
    bonuses: [],
    payoutTiers: [],
  };

  const paidOption = {
    name: "Standard",
    description: null,
    amount: 20,
    vipContribution: 20,
    chips: 5000,
  };

  it("allows a freeroll without payout tiers", () => {
    expect(isStandaloneRulesetEligible(ruleset)).toBe(true);
  });

  it("allows VIP contributions when payout tiers exist", () => {
    expect(
      isStandaloneRulesetEligible({
        ...ruleset,
        buyIn: { amount: 50, vipContribution: 10, chips: 10000 },
        payoutTiers: [{ minPlayers: 8, basisPoints: [10000] }],
      }),
    ).toBe(true);
  });

  it("requires payout tiers for a paid buy-in", () => {
    expect(
      isStandaloneRulesetEligible({
        ...ruleset,
        buyIn: { amount: 50, vipContribution: 50, chips: 10000 },
      }),
    ).toBe(false);
  });

  it("requires payout tiers for paid rebuys", () => {
    expect(
      isStandaloneRulesetEligible({
        ...ruleset,
        rebuys: {
          limit: 1,
          options: [
            {
              ...paidOption,
              countsToward: { tournament: true, season: true },
            },
          ],
        },
      }),
    ).toBe(false);
  });

  it("requires payout tiers for paid add-ons", () => {
    expect(
      isStandaloneRulesetEligible({
        ...ruleset,
        addOns: [paidOption],
      }),
    ).toBe(false);
  });
});

describe("tournament scheduling", () => {
  const now = new Date("2027-01-10T18:00:00Z");

  it("allows a future date without warnings", () => {
    expect(getSchedulingWarnings(scheduledAt, [], now)).toEqual({
      inPast: false,
      sameDay: false,
    });
  });

  it("warns about past dates", () => {
    expect(
      getSchedulingWarnings(new Date("2027-01-01T18:00:00Z"), [], now),
    ).toEqual({
      inPast: true,
      sameDay: false,
    });
  });

  it("warns about another tournament on the same day", () => {
    expect(
      getSchedulingWarnings(
        scheduledAt,
        [new Date("2027-01-17T04:00:00Z")],
        now,
      ),
    ).toEqual({
      inPast: false,
      sameDay: true,
    });
  });

  it("reports both warnings together", () => {
    const past = new Date("2027-01-01T18:00:00Z");

    expect(getSchedulingWarnings(past, [past], now)).toEqual({
      inPast: true,
      sameDay: true,
    });
  });

  it("recognizes the same Pacific day across UTC midnight", () => {
    expect(
      isSameLeagueDay(
        new Date("2027-01-16T23:00:00Z"),
        new Date("2027-01-17T02:00:00Z"),
      ),
    ).toBe(true);
  });

  it("distinguishes Pacific dates within the same UTC day", () => {
    expect(
      isSameLeagueDay(
        new Date("2027-01-17T07:59:00Z"),
        new Date("2027-01-17T08:00:00Z"),
      ),
    ).toBe(false);
  });

  it("accounts for Pacific daylight saving time", () => {
    expect(
      isSameLeagueDay(
        new Date("2027-07-17T06:59:00Z"),
        new Date("2027-07-17T07:00:00Z"),
      ),
    ).toBe(false);
  });
});

describe("tournament lifecycle endpoint validation", () => {
  const actionFields = { id, version: 1 };

  it("accepts each action through its corresponding schema", () => {
    expect(
      publishTournamentSchema.safeParse({
        ...actionFields,
        action: "publish",
      }).success,
    ).toBe(true);

    expect(
      postponeTournamentSchema.safeParse({
        ...actionFields,
        action: "postpone",
      }).success,
    ).toBe(true);

    expect(
      rescheduleTournamentSchema.safeParse({
        ...actionFields,
        action: "reschedule",
        scheduledAt,
      }).success,
    ).toBe(true);

    expect(
      cancelTournamentSchema.safeParse({
        ...actionFields,
        action: "cancel",
      }).success,
    ).toBe(true);
  });

  it.each([
    "publish",
    "reschedule",
    "cancel",
  ])("prevents %s through the postponement schema", (action) => {
    expect(
      postponeTournamentSchema.safeParse({
        ...actionFields,
        action,
      }).success,
    ).toBe(false);
  });

  it("prevents additional tournament changes during postponement", () => {
    expect(
      postponeTournamentSchema.safeParse({
        ...actionFields,
        action: "postpone",
        name: "Changed Tournament",
        rulesetId,
      }).success,
    ).toBe(false);
  });

  it("rejects a client-supplied actor ID", () => {
    expect(
      postponeTournamentSchema.safeParse({
        ...actionFields,
        action: "postpone",
        actorId: "another-user",
      }).success,
    ).toBe(false);
  });
});
