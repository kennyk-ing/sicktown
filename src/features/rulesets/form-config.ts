import { formOptions, revalidateLogic } from "@tanstack/react-form";
import { z } from "zod";
import {
  type PurchaseOption,
  type RulesetInput,
  rulesetInputSchema,
} from "./schemas";

// Number fields are null while empty.
const numericField = z.number().nullable();

const description = z
  .string()
  .trim()
  .transform((value) => value || null);

const playerLimits = z.strictObject({
  min: numericField,
  cap: numericField,
  waitlist: numericField,
});

const chipPurchase = z.strictObject({
  amount: numericField,
  vipContribution: numericField,
  chips: numericField,
});

const purchaseOption = chipPurchase.extend({
  name: z.string(),
  description,
});

const rebuyOption = purchaseOption.extend({
  countsToward: z.strictObject({
    tournament: z.boolean(),
    season: z.boolean(),
  }),
});

const rebuys = z.strictObject({
  limit: numericField,
  unlimited: z.boolean(),
  options: z.array(rebuyOption),
});

const bonus = z.strictObject({
  name: z.string(),
  chips: numericField,
});

const payoutTier = z.strictObject({
  minPlayers: numericField,
  percentages: z.array(numericField),
});

export const rulesetFormSchema = z
  .strictObject({
    name: z.string(),
    description,
    playerLimits,
    buyIn: chipPurchase,
    rebuys,
    addOns: z.array(purchaseOption),
    bonuses: z.array(bonus),
    payoutTiers: z.array(payoutTier),
  })
  .transform(({ rebuys, payoutTiers, ...values }, ctx) => {
    // A blank limit must not accidentally enable unlimited rebuys.
    const limit = rebuys.unlimited ? null : (rebuys.limit ?? undefined);

    const tiers = payoutTiers.map(({ minPlayers, percentages }, tierIndex) => ({
      // The first payout tier always starts at minimum attendance.
      minPlayers: tierIndex === 0 ? values.playerLimits.min : minPlayers,
      basisPoints: percentages.map((percentage, placeIndex) => {
        if (percentage === null) return null;

        // Round to avoid floating-point errors such as 0.29 * 100.
        const basisPoints = Math.round(percentage * 100);

        // Report precision errors without skipping unrelated validation.
        if (basisPoints / 100 !== percentage) {
          ctx.addIssue({
            code: "custom",
            message: "Use at most two decimal places",
            path: ["payoutTiers", tierIndex, "percentages", placeIndex],
          });
        }

        return basisPoints;
      }),
    }));

    const result = rulesetInputSchema.safeParse(
      {
        ...values,
        rebuys: {
          limit,
          options: rebuys.options,
        },
        payoutTiers: tiers,
      },
      {
        error: (issue) => {
          if (
            issue.code === "invalid_type" &&
            issue.expected === "number" &&
            issue.input == null
          ) {
            return "Enter a number";
          }
        },
      },
    );

    if (!result.success) {
      for (const issue of result.error.issues) {
        // Associate domain errors with the corresponding form fields.
        const path = issue.path.map((part) =>
          part === "basisPoints" ? "percentages" : part,
        );

        ctx.addIssue({
          code: "custom",
          message: issue.message,
          path,
        });
      }

      return z.NEVER;
    }

    return result.data;
  });

export type RulesetFormValues = z.input<typeof rulesetFormSchema>;

// Rebuys and add-ons share the same purchase fields.
function toPurchaseFormValues(option: PurchaseOption) {
  return {
    name: option.name,
    description: option.description ?? "",
    amount: option.amount,
    vipContribution: option.vipContribution,
    chips: option.chips,
  };
}

// Populate the form for editing or duplicating an existing ruleset.
// Only include editable fields and create independent nested values.
export function toRulesetFormValues(ruleset: RulesetInput): RulesetFormValues {
  return {
    name: ruleset.name,
    description: ruleset.description ?? "",

    playerLimits: { ...ruleset.playerLimits },
    buyIn: { ...ruleset.buyIn },

    rebuys: {
      limit: ruleset.rebuys.limit,
      unlimited: ruleset.rebuys.limit === null,
      options: ruleset.rebuys.options.map((option) => ({
        ...toPurchaseFormValues(option),
        countsToward: { ...option.countsToward },
      })),
    },

    addOns: ruleset.addOns.map(toPurchaseFormValues),

    bonuses: ruleset.bonuses.map(({ name, chips }) => ({
      name,
      chips,
    })),

    // The form derives the first tier's threshold from minimum attendance.
    payoutTiers: [...ruleset.payoutTiers]
      .sort((a, b) => a.minPlayers - b.minPlayers)
      .map(({ minPlayers, basisPoints }) => ({
        minPlayers,
        percentages: basisPoints.map((share) => share / 100),
      })),
  };
}

export const purchaseOptionDefaults: RulesetFormValues["addOns"][number] = {
  name: "",
  description: "",
  amount: null,
  vipContribution: 0,
  chips: null,
};

const defaultValues: RulesetFormValues = {
  name: "",
  description: "",

  playerLimits: {
    min: null,
    cap: null,
    waitlist: 0,
  },

  buyIn: {
    amount: null,
    vipContribution: 0,
    chips: null,
  },

  rebuys: {
    limit: 0,
    unlimited: false,
    options: [],
  },

  addOns: [],
  bonuses: [],
  payoutTiers: [],
};

export const rulesetFormOptions = formOptions({
  defaultValues,
  validationLogic: revalidateLogic(),
  validators: {
    onDynamic: rulesetFormSchema,
  },
});

type RebuyOptions = RulesetFormValues["rebuys"]["options"];

export function hasCountedRebuys(options: RebuyOptions) {
  return options.some((option) => option.countsToward.tournament);
}

// Only initialize or reset the limit when crossing between
// having counted rebuys and having none.
export function getRebuyLimitChange(
  previous: RebuyOptions,
  next: RebuyOptions,
) {
  const hadCountedRebuys = hasCountedRebuys(previous);
  const hasCounted = hasCountedRebuys(next);

  if (hadCountedRebuys === hasCounted) return undefined;

  return {
    limit: hasCounted ? 1 : 0,
    unlimited: false,
  };
}
