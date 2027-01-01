import { z } from "zod";
import type {
  AddOnOption as DbAddOnOption,
  BonusOption as DbBonusOption,
} from "#/db/schema";
import { tournamentReasonSchema } from "#/features/tournaments/schemas";
import { idSchema } from "#/lib/validation";

const maximumNameLength = 100;

function nameSchema(requiredMessage: string) {
  return z
    .string()
    .trim()
    .min(1, requiredMessage)
    .max(
      maximumNameLength,
      `Name cannot exceed ${maximumNameLength} characters`,
    );
}

// Database-generated fields shared by stored ruleset children.
const childFields = {
  id: idSchema,
  rulesetId: idSchema,
  createdAt: z.date(),
  updatedAt: z.date(),
};

// Player limits

const capacityFields = z.object({
  min: z.int32().min(2, "Require at least two players"),
  cap: z.int32().min(2, "Allow at least two players"),
});

export const playerLimitsSchema = z
  .strictObject({
    ...capacityFields.shape,
    waitlist: z.int32().nonnegative(),
  })
  .refine((limits) => limits.cap >= limits.min, {
    error: "Player capacity cannot be less than minimum attendance",
    path: ["cap"],
    // An incomplete waitlist field shouldn't prevent capacity validation.
    when: ({ value }) => capacityFields.safeParse(value).success,
  });

export type PlayerLimits = z.infer<typeof playerLimitsSchema>;

// Chip purchases

const purchaseAmounts = z.object({
  amount: z.int32().nonnegative(),
  vipContribution: z.int32().nonnegative(),
});

// Buy-ins, rebuys and add-ons share the same financial rules.
export const chipPurchaseSchema = z
  .strictObject({
    ...purchaseAmounts.shape,
    chips: z.int32().positive(),
  })
  .refine((purchase) => purchase.vipContribution <= purchase.amount, {
    error: "VIP contribution cannot exceed the purchase amount",
    path: ["vipContribution"],
    // An incomplete chip amount shouldn't prevent financial validation.
    when: ({ value }) => purchaseAmounts.safeParse(value).success,
  });

export type ChipPurchase = z.infer<typeof chipPurchaseSchema>;

const purchaseOptionSchema = chipPurchaseSchema.safeExtend({
  name: nameSchema("Name is required"),
  description: z.string().trim().nullable().default(null),
});

export type PurchaseOption = z.infer<typeof purchaseOptionSchema>;

// Option names must be unique within their own collection.
function validateUniqueNames(
  options: { name: string }[],
  ctx: z.RefinementCtx,
) {
  const names = new Set<string>();

  options.forEach(({ name }, index) => {
    const normalized = name.toLowerCase();

    if (names.has(normalized)) {
      ctx.addIssue({
        code: "custom",
        message: "Option names must be unique",
        path: [index, "name"],
      });
    }

    names.add(normalized);
  });
}

// Rebuys

export const rebuyOptionInputSchema = purchaseOptionSchema.safeExtend({
  countsToward: z.strictObject({
    tournament: z.boolean(),
    season: z.boolean(),
  }),
});

export const rebuyOptionSchema = rebuyOptionInputSchema.safeExtend(childFields);

export type RebuyOption = z.infer<typeof rebuyOptionSchema>;

export const rebuysInputSchema = z
  .strictObject({
    // Require an explicit null for unlimited rebuys.
    limit: z.int32().nonnegative().nullable(),
    options: z.array(rebuyOptionInputSchema).superRefine(validateUniqueNames),
  })
  .superRefine((rebuys, ctx) => {
    const hasCountedRebuys = rebuys.options.some(
      (option) => option.countsToward.tournament,
    );

    if (hasCountedRebuys && rebuys.limit === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Allow at least one rebuy or remove counted rebuy options",
        path: ["limit"],
      });
    }

    if (!hasCountedRebuys && rebuys.limit !== 0) {
      ctx.addIssue({
        code: "custom",
        message:
          "Set the rebuy limit to zero when no rebuy options count toward it",
        path: ["limit"],
      });
    }
  });

export const rebuysSchema = rebuysInputSchema.safeExtend({
  options: z.array(rebuyOptionSchema).superRefine(validateUniqueNames),
});

// Add-ons

export const addOnOptionInputSchema = purchaseOptionSchema;

export const addOnOptionSchema = z.toZod<DbAddOnOption>()(
  addOnOptionInputSchema.safeExtend(childFields),
);

export type AddOnOption = z.infer<typeof addOnOptionSchema>;

// Bonuses

export const bonusOptionInputSchema = z.strictObject({
  name: nameSchema("Bonus name is required"),
  chips: z.int32().positive(),
});

export const bonusOptionSchema = z.toZod<DbBonusOption>()(
  bonusOptionInputSchema.safeExtend(childFields),
);

export type BonusOption = z.infer<typeof bonusOptionSchema>;

// Payout tiers

const fullPayout = 10_000; // 100% in basis points.

const payoutSharesSchema = z
  .array(z.int32().positive().max(fullPayout))
  .min(1, "At least one place must be paid")
  .refine(
    (shares) => shares.reduce((sum, share) => sum + share, 0) === fullPayout,
    "Payouts must total 100%",
  );

export const payoutTierInputSchema = z
  .strictObject({
    minPlayers: z.int32().min(2, "Require at least two players"),
    basisPoints: payoutSharesSchema,
  })
  .refine((tier) => tier.basisPoints.length <= tier.minPlayers, {
    error: "Paid places cannot exceed minimum attendance",
    path: ["basisPoints"],
  });

export const payoutTierSchema = payoutTierInputSchema.safeExtend(childFields);

export type PayoutTier = z.infer<typeof payoutTierSchema>;

function validateUniqueThresholds(
  tiers: { minPlayers: number }[],
  ctx: z.RefinementCtx,
) {
  const thresholds = new Set<number>();

  tiers.forEach(({ minPlayers }, index) => {
    if (thresholds.has(minPlayers)) {
      ctx.addIssue({
        code: "custom",
        message: "Each payout tier must have a unique minimum player count",
        path: [index, "minPlayers"],
      });
    }

    thresholds.add(minPlayers);
  });
}

// Rulesets

const rulesetInputObject = z.strictObject({
  name: nameSchema("Ruleset name is required"),
  description: z.string().trim().nullable().default(null),

  playerLimits: playerLimitsSchema,
  buyIn: chipPurchaseSchema,
  rebuys: rebuysInputSchema,

  addOns: z.array(addOnOptionInputSchema).superRefine(validateUniqueNames),
  bonuses: z.array(bonusOptionInputSchema).superRefine(validateUniqueNames),
  payoutTiers: z
    .array(payoutTierInputSchema)
    .superRefine(validateUniqueThresholds),
});

export type RulesetInput = z.infer<typeof rulesetInputObject>;

function validatePayoutThresholds(ruleset: RulesetInput, ctx: z.RefinementCtx) {
  const { playerLimits, payoutTiers } = ruleset;

  if (payoutTiers.length === 0) return;

  // The payout structure must cover minimum attendance.
  if (payoutTiers.every((tier) => tier.minPlayers > playerLimits.min)) {
    ctx.addIssue({
      code: "custom",
      message: "Lowest payout threshold must equal minimum attendance",
      path: ["payoutTiers"],
    });
  }

  payoutTiers.forEach(({ minPlayers }, index) => {
    if (minPlayers < playerLimits.min) {
      ctx.addIssue({
        code: "custom",
        message: "Minimum players cannot be below minimum attendance",
        path: ["payoutTiers", index, "minPlayers"],
      });
    }

    if (minPlayers > playerLimits.cap) {
      ctx.addIssue({
        code: "custom",
        message: "Minimum players cannot exceed tournament capacity",
        path: ["payoutTiers", index, "minPlayers"],
      });
    }
  });
}

function validatePayoutFunding(ruleset: RulesetInput, ctx: z.RefinementCtx) {
  if (ruleset.payoutTiers.length > 0) return;

  const purchases = [
    ruleset.buyIn,
    ...ruleset.rebuys.options,
    ...ruleset.addOns,
  ];

  // A satellite may contribute its entire buy-in to the VIP pot.
  if (
    purchases.some((purchase) => purchase.amount > purchase.vipContribution)
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Payout tiers are required when purchases fund the prize pool",
      path: ["payoutTiers"],
    });
  }
}

export const rulesetInputSchema = rulesetInputObject
  .superRefine(validatePayoutThresholds)
  .superRefine(validatePayoutFunding);

const versionSchema = z.int32().positive();

// Updates must identify the ruleset and the version originally loaded.
export const updateRulesetSchema = rulesetInputSchema.safeExtend({
  id: idSchema,
  version: versionSchema,
  confirmedTournamentIds: z.array(idSchema).optional(),
  reason: tournamentReasonSchema.optional(),
});

export type UpdateRulesetInput = z.infer<typeof updateRulesetSchema>;

export const setRulesetRetiredSchema = z.strictObject({
  id: idSchema,
  retired: z.boolean(),
});

export type SetRulesetRetiredInput = z.infer<typeof setRulesetRetiredSchema>;

export const deleteRulesetSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});

export type DeleteRulesetInput = z.infer<typeof deleteRulesetSchema>;

// Stored rulesets inherit the same configuration validation as new rulesets.
const rulesetObject = rulesetInputSchema.safeExtend({
  id: idSchema,
  version: versionSchema,
  lockedAt: z.date().nullable(),
  retiredAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),

  rebuys: rebuysSchema,
  addOns: z.array(addOnOptionSchema).superRefine(validateUniqueNames),
  bonuses: z.array(bonusOptionSchema).superRefine(validateUniqueNames),
  payoutTiers: z.array(payoutTierSchema).superRefine(validateUniqueThresholds),
});

export type Ruleset = z.infer<typeof rulesetObject>;

function validateRulesetOwnership(ruleset: Ruleset, ctx: z.RefinementCtx) {
  function validateChildren(children: { rulesetId: string }[], path: string[]) {
    children.forEach((child, index) => {
      if (child.rulesetId !== ruleset.id) {
        ctx.addIssue({
          code: "custom",
          message: "Record belongs to a different ruleset",
          path: [...path, index, "rulesetId"],
        });
      }
    });
  }

  validateChildren(ruleset.rebuys.options, ["rebuys", "options"]);
  validateChildren(ruleset.addOns, ["addOns"]);
  validateChildren(ruleset.bonuses, ["bonuses"]);
  validateChildren(ruleset.payoutTiers, ["payoutTiers"]);
}

export const rulesetSchema = rulesetObject.superRefine(
  validateRulesetOwnership,
);
