import { assert, describe, expect, it } from "vitest";
import {
  getRebuyLimitChange,
  type RulesetFormValues,
  rulesetFormSchema,
  toRulesetFormValues,
} from "./form-config";

const validForm: RulesetFormValues = {
  name: "Regular",
  description: "",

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
    unlimited: false,
    options: [
      {
        name: "Standard",
        description: "",
        amount: 40,
        vipContribution: 0,
        chips: 10000,
        countsToward: {
          tournament: true,
          season: true,
        },
      },
    ],
  },

  addOns: [],
  bonuses: [],

  payoutTiers: [
    {
      minPlayers: 12,
      percentages: [60, 40],
    },
  ],
};

function errorPaths(values: RulesetFormValues) {
  const result = rulesetFormSchema.safeParse(values);

  assert(!result.success);

  return result.error.issues.map((issue) => issue.path);
}

describe("rulesetFormSchema", () => {
  it("normalizes blank descriptions to null", () => {
    const result = rulesetFormSchema.parse({
      ...validForm,
      description: "   ",
    });

    expect(result.description).toBeNull();
    expect(result.rebuys.options[0].description).toBeNull();
  });

  it("submits a satellite with no local prize pool or optional purchases", () => {
    const result = rulesetFormSchema.parse({
      ...validForm,
      buyIn: { amount: 50, vipContribution: 50, chips: 10000 },
      rebuys: { limit: 0, unlimited: false, options: [] },
      payoutTiers: [],
    });

    expect(result.rebuys).toEqual({ limit: 0, options: [] });
    expect(result.payoutTiers).toEqual([]);
  });

  it("keeps a blank trailing place on the correct tier even when the others total 100%", () => {
    const paths = errorPaths({
      ...validForm,
      payoutTiers: [
        ...validForm.payoutTiers,
        { minPlayers: 20, percentages: [65, 35, null] },
      ],
    });

    expect(paths).toContainEqual(["payoutTiers", 1, "percentages", 2]);
  });

  it("distinguishes a zero percentage from a missing place", () => {
    const paths = errorPaths({
      ...validForm,
      payoutTiers: [{ minPlayers: null, percentages: [100, 0] }],
    });

    expect(paths).toContainEqual(["payoutTiers", 0, "percentages", 1]);
  });

  it("attaches duplicate option errors to the later name in the correct collection", () => {
    const option = {
      name: "Extra",
      description: "",
      amount: 10,
      vipContribution: 0,
      chips: 500,
    };
    const paths = errorPaths({
      ...validForm,
      addOns: [option, { ...option, name: " extra " }],
      bonuses: [
        { name: "Early", chips: 500 },
        { name: "EARLY", chips: 1000 },
      ],
    });

    expect(paths).toContainEqual(["addOns", 1, "name"]);
    expect(paths).toContainEqual(["bonuses", 1, "name"]);
  });

  it("preserves a configured rebuy limit", () => {
    const result = rulesetFormSchema.parse(validForm);

    expect(result.rebuys.limit).toBe(1);
    expect(result.rebuys).not.toHaveProperty("unlimited");
  });

  it.each([
    null,
    0,
    3,
  ])("submits unlimited rebuys when the previous limit is %s", (limit) => {
    const result = rulesetFormSchema.parse({
      ...validForm,
      rebuys: {
        ...validForm.rebuys,
        limit,
        unlimited: true,
      },
    });

    expect(result.rebuys.limit).toBeNull();
  });

  it("rejects a blank rebuy limit unless unlimited is selected", () => {
    const paths = errorPaths({
      ...validForm,
      rebuys: {
        ...validForm.rebuys,
        limit: null,
      },
    });

    expect(paths).toContainEqual(["rebuys", "limit"]);
  });

  it("reports multiple blank numeric fields independently", () => {
    const paths = errorPaths({
      ...validForm,
      playerLimits: {
        ...validForm.playerLimits,
        min: null,
      },
      buyIn: {
        ...validForm.buyIn,
        amount: null,
        chips: null,
      },
    });

    expect(paths).toEqual(
      expect.arrayContaining([
        ["playerLimits", "min"],
        ["buyIn", "amount"],
        ["buyIn", "chips"],
      ]),
    );
  });

  it("converts payout percentages to integer basis points", () => {
    const result = rulesetFormSchema.parse({
      ...validForm,
      payoutTiers: [
        {
          minPlayers: 12,
          percentages: [50, 33.33, 16.38, 0.29],
        },
      ],
    });

    expect(result.payoutTiers).toEqual([
      {
        minPlayers: 12,
        basisPoints: [5000, 3333, 1638, 29],
      },
    ]);
  });

  it("rejects percentages with more than two decimal places", () => {
    const paths = errorPaths({
      ...validForm,
      payoutTiers: [
        {
          minPlayers: 12,
          percentages: [66.666, 33.334],
        },
      ],
    });

    expect(paths).toContainEqual(["payoutTiers", 0, "percentages", 0]);
  });

  it("reports blank payout percentages against their individual fields", () => {
    const paths = errorPaths({
      ...validForm,
      payoutTiers: [
        {
          minPlayers: 12,
          percentages: [60, null],
        },
      ],
    });

    expect(paths).toContainEqual(["payoutTiers", 0, "percentages", 1]);
  });

  it("reports payout total errors against the form's percentage field", () => {
    const paths = errorPaths({
      ...validForm,
      payoutTiers: [
        {
          minPlayers: 12,
          percentages: [60, 30],
        },
      ],
    });

    expect(paths).toContainEqual(["payoutTiers", 0, "percentages"]);
  });

  it("preserves nested business validation error paths", () => {
    const paths = errorPaths({
      ...validForm,
      rebuys: {
        ...validForm.rebuys,
        options: [
          {
            ...validForm.rebuys.options[0],
            vipContribution: 100,
          },
        ],
      },
    });

    expect(paths).toContainEqual(["rebuys", "options", 0, "vipContribution"]);
  });

  it("reports blank fields and independent business rule violations together", () => {
    const paths = errorPaths({
      ...validForm,
      buyIn: {
        ...validForm.buyIn,
        chips: null,
      },
      payoutTiers: [
        {
          minPlayers: 12,
          percentages: [60, 30],
        },
      ],
    });

    expect(paths).toEqual(
      expect.arrayContaining([
        ["buyIn", "chips"],
        ["payoutTiers", 0, "percentages"],
      ]),
    );
  });

  it("reports independent cross-field violations when a number is blank", () => {
    const paths = errorPaths({
      ...validForm,
      playerLimits: {
        ...validForm.playerLimits,
        cap: 8,
      },
      buyIn: {
        ...validForm.buyIn,
        chips: null,
        vipContribution: 60,
      },
    });

    expect(paths).toEqual(
      expect.arrayContaining([
        ["buyIn", "chips"],
        ["playerLimits", "cap"],
        ["buyIn", "vipContribution"],
      ]),
    );
  });

  it("reports percentage precision errors alongside unrelated field errors", () => {
    const paths = errorPaths({
      ...validForm,
      name: "",
      payoutTiers: [
        {
          minPlayers: 12,
          percentages: [66.666, 33.334],
        },
      ],
    });

    expect(paths).toEqual(
      expect.arrayContaining([
        ["name"],
        ["payoutTiers", 0, "percentages", 0],
        ["payoutTiers", 0, "percentages", 1],
      ]),
    );
  });

  it("validates purchase amounts when an option's chip amount is blank", () => {
    const paths = errorPaths({
      ...validForm,
      addOns: [
        {
          name: "Standard",
          description: "",
          amount: 20,
          vipContribution: 30,
          chips: null,
        },
      ],
    });

    expect(paths).toEqual(
      expect.arrayContaining([
        ["addOns", 0, "chips"],
        ["addOns", 0, "vipContribution"],
      ]),
    );
  });

  it("derives the first payout threshold from minimum attendance", () => {
    const result = rulesetFormSchema.parse({
      ...validForm,
      playerLimits: {
        ...validForm.playerLimits,
        min: 8,
      },
      payoutTiers: [
        {
          minPlayers: null,
          percentages: [60, 40],
        },
      ],
    });

    expect(result.payoutTiers[0].minPlayers).toBe(8);
  });

  it("updates the first payout threshold without changing subsequent tiers", () => {
    const result = rulesetFormSchema.parse({
      ...validForm,
      playerLimits: {
        ...validForm.playerLimits,
        min: 10,
      },
      payoutTiers: [
        {
          minPlayers: 12,
          percentages: [60, 40],
        },
        {
          minPlayers: 16,
          percentages: [50, 30, 20],
        },
      ],
    });

    expect(result.payoutTiers).toEqual([
      {
        minPlayers: 10,
        basisPoints: [6000, 4000],
      },
      {
        minPlayers: 16,
        basisPoints: [5000, 3000, 2000],
      },
    ]);
  });

  it("rejects subsequent payout thresholds below minimum attendance", () => {
    const paths = errorPaths({
      ...validForm,
      payoutTiers: [
        {
          minPlayers: null,
          percentages: [60, 40],
        },
        {
          minPlayers: 8,
          percentages: [50, 30, 20],
        },
      ],
    });

    expect(paths).toContainEqual(["payoutTiers", 1, "minPlayers"]);
  });
});

describe("toRulesetFormValues", () => {
  it("restores editable values from a submitted configuration", () => {
    const input = rulesetFormSchema.parse(validForm);

    expect(toRulesetFormValues(input)).toEqual(validForm);
  });

  it("restores unlimited rebuys", () => {
    const input = rulesetFormSchema.parse({
      ...validForm,
      rebuys: {
        ...validForm.rebuys,
        unlimited: true,
      },
    });

    const values = toRulesetFormValues(input);

    expect(values.rebuys.limit).toBeNull();
    expect(values.rebuys.unlimited).toBe(true);
    expect(rulesetFormSchema.parse(values)).toEqual(input);
  });

  it("preserves add-ons, bonuses and optional descriptions", () => {
    const input = rulesetFormSchema.parse({
      ...validForm,
      addOns: [
        {
          name: "Extra Stack",
          description: "",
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
    });

    const values = toRulesetFormValues(input);

    expect(values.addOns[0].description).toBe("");
    expect(values.bonuses).toEqual(input.bonuses);
    expect(rulesetFormSchema.parse(values)).toEqual(input);
  });

  it("preserves fractional payout percentages and finishing order", () => {
    const input = rulesetFormSchema.parse(validForm);

    input.payoutTiers = [
      {
        minPlayers: 12,
        basisPoints: [5000, 3333, 1638, 29],
      },
    ];

    const values = toRulesetFormValues(input);

    expect(values.payoutTiers).toEqual([
      {
        minPlayers: 12,
        percentages: [50, 33.33, 16.38, 0.29],
      },
    ]);

    expect(rulesetFormSchema.parse(values)).toEqual(input);
  });

  it("places the lowest payout threshold first without changing the source", () => {
    const input = rulesetFormSchema.parse(validForm);

    input.payoutTiers = [
      { minPlayers: 20, basisPoints: [5000, 3000, 2000] },
      { minPlayers: 12, basisPoints: [6000, 4000] },
    ];

    const values = toRulesetFormValues(input);

    expect(values.payoutTiers).toEqual([
      { minPlayers: 12, percentages: [60, 40] },
      { minPlayers: 20, percentages: [50, 30, 20] },
    ]);

    expect(input.payoutTiers[0].minPlayers).toBe(20);

    expect(rulesetFormSchema.parse(values).payoutTiers).toEqual([
      input.payoutTiers[1],
      input.payoutTiers[0],
    ]);
  });

  it("excludes stored identifiers and lifecycle fields", () => {
    const input = rulesetFormSchema.parse(validForm);
    const id = crypto.randomUUID();

    const stored = {
      ...input,
      id,
      version: 3,
      lockedAt: new Date(),
      retiredAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      rebuys: {
        ...input.rebuys,
        options: input.rebuys.options.map((option) => ({
          ...option,
          id: crypto.randomUUID(),
          rulesetId: id,
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
      },
    };

    expect(toRulesetFormValues(stored)).toEqual(validForm);
  });

  it("allows editing without modifying the original configuration", () => {
    const input = rulesetFormSchema.parse(validForm);
    const original = structuredClone(input);

    const values = toRulesetFormValues(input);

    values.playerLimits.cap = 30;
    values.buyIn.amount = 75;
    values.rebuys.options[0].countsToward.season = false;
    values.payoutTiers[0].percentages[0] = 75;

    expect(input).toEqual(original);
  });
});

describe("getRebuyLimitChange", () => {
  const standard = validForm.rebuys.options[0];

  const exempt = {
    ...standard,
    name: "Royalty Rebuy",
    countsToward: {
      tournament: false,
      season: false,
    },
  };

  const jBuy = {
    ...standard,
    name: "J-buy",
    countsToward: {
      tournament: true,
      season: false,
    },
  };

  it("initializes the limit when adding the first counted rebuy", () => {
    expect(getRebuyLimitChange([], [standard])).toEqual({
      limit: 1,
      unlimited: false,
    });
  });

  it("initializes the limit when exempt rebuys already exist", () => {
    expect(getRebuyLimitChange([exempt], [exempt, standard])).toEqual({
      limit: 1,
      unlimited: false,
    });
  });

  it("preserves the limit when adding another counted rebuy", () => {
    expect(getRebuyLimitChange([standard], [standard, jBuy])).toBeUndefined();
  });

  it("preserves the limit while a counted rebuy remains", () => {
    expect(getRebuyLimitChange([standard, jBuy], [jBuy])).toBeUndefined();
  });

  it("resets the limit when removing the last counted rebuy", () => {
    expect(getRebuyLimitChange([standard], [])).toEqual({
      limit: 0,
      unlimited: false,
    });
  });

  it("resets the limit when only exempt rebuys remain", () => {
    expect(getRebuyLimitChange([standard, exempt], [exempt])).toEqual({
      limit: 0,
      unlimited: false,
    });
  });

  it("leaves the limit unchanged when adding an exempt rebuy", () => {
    expect(getRebuyLimitChange([], [exempt])).toBeUndefined();
  });
});
