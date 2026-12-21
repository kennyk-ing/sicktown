import { z } from "zod";
import type {
  AddOnOption as DbAddOnOption,
  ChipBonusOption as DbChipBonusOption,
  PayoutTier as DbPayoutTier,
  RebuyOption as DbRebuyOption,
  Ruleset as DbRuleset,
} from "#/db/schema";
import { idSchema } from "#/lib/validation";

export const baseRulesetInputSchema = z
  .strictObject({
    name: z.string().trim().min(1, "Ruleset name is required"),
    description: z.string().trim().nullable().default(null),

    minimumPlayers: z.int32().min(2, "Require at least two players"),
    playerCapacity: z.int32().min(2, "Allow at least two players"),
    waitlistCapacity: z.int32().nonnegative(),

    buyInAmount: z.int32().nonnegative(),
    buyInVipContribution: z.int32().nonnegative(),
    buyInChips: z.int32().positive(),

    // Require an explicit null for unlimited rebuys.
    rebuyLimit: z.int32().nonnegative().nullable(),
  })
  .refine((rules) => rules.buyInVipContribution <= rules.buyInAmount, {
    error: "VIP contribution cannot exceed the buy-in",
    path: ["buyInVipContribution"],
  })
  .refine((rules) => rules.playerCapacity >= rules.minimumPlayers, {
    error: "Player capacity cannot be less than minimum attendance",
    path: ["playerCapacity"],
  });

export const baseRulesetSchema = z.toZod<DbRuleset>()(
  baseRulesetInputSchema.safeExtend({
    id: idSchema,
    lockedAt: z.date().nullable(),
    retiredAt: z.date().nullable(),
    createdAt: z.date(),
    updatedAt: z.date(),
  }),
);

export type BaseRuleset = z.infer<typeof baseRulesetSchema>;

// Buy-ins, rebuys and add-ons share the same financial rules.
export const chipPurchaseSchema = z
  .strictObject({
    amount: z.int32().nonnegative(),
    vipContribution: z.int32().nonnegative(),
    chips: z.int32().positive(),
  })
  .refine((purchase) => purchase.vipContribution <= purchase.amount, {
    error: "VIP contribution cannot exceed the purchase amount",
    path: ["vipContribution"],
  });

export type ChipPurchase = z.infer<typeof chipPurchaseSchema>;

const purchaseOptionSchema = chipPurchaseSchema.safeExtend({
  name: z.string().trim().min(1, "Name is required"),
  description: z.string().trim().nullable().default(null),
});

export type PurchaseOption = z.infer<typeof purchaseOptionSchema>;

export const rebuyOptionInputSchema = purchaseOptionSchema.safeExtend({
  countsTowardTournamentLimit: z.boolean(),
  countsTowardSeasonLimit: z.boolean(),
});

export const addOnOptionInputSchema = purchaseOptionSchema;

// Database fields shared by all ruleset child tables.
const childFields = {
  id: idSchema,
  rulesetId: idSchema,
  createdAt: z.date(),
  updatedAt: z.date(),
};

export const rebuyOptionSchema = z.toZod<DbRebuyOption>()(
  rebuyOptionInputSchema.safeExtend(childFields),
);

export type RebuyOption = z.infer<typeof rebuyOptionSchema>;

export const addOnOptionSchema = z.toZod<DbAddOnOption>()(
  addOnOptionInputSchema.safeExtend(childFields),
);

export type AddOnOption = z.infer<typeof addOnOptionSchema>;

export const chipBonusOptionInputSchema = z.strictObject({
  name: z.string().trim().min(1, "Bonus name is required"),
  chips: z.int32().positive(),
});

export const chipBonusOptionSchema = z.toZod<DbChipBonusOption>()(
  chipBonusOptionInputSchema.safeExtend(childFields),
);

export type ChipBonusOption = z.infer<typeof chipBonusOptionSchema>;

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
    minimumPlayers: z.int32().min(2, "Require at least two players"),
    payoutBasisPoints: payoutSharesSchema,
  })
  .refine((tier) => tier.payoutBasisPoints.length <= tier.minimumPlayers, {
    error: "Paid places cannot exceed minimum attendance",
    path: ["payoutBasisPoints"],
  });

export const payoutTierSchema = z.toZod<DbPayoutTier>()(
  payoutTierInputSchema.safeExtend(childFields),
);

export type PayoutTier = z.infer<typeof payoutTierSchema>;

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

function validateUniqueThresholds(
  tiers: { minimumPlayers: number }[],
  ctx: z.RefinementCtx,
) {
  const thresholds = new Set<number>();

  tiers.forEach(({ minimumPlayers }, index) => {
    if (thresholds.has(minimumPlayers)) {
      ctx.addIssue({
        code: "custom",
        message: "Each payout tier must have a unique minimum player count",
        path: [index, "minimumPlayers"],
      });
    }

    thresholds.add(minimumPlayers);
  });
}

const rulesetInputObject = baseRulesetInputSchema.safeExtend({
  rebuyOptions: z
    .array(rebuyOptionInputSchema)
    .superRefine(validateUniqueNames),
  addOnOptions: z
    .array(addOnOptionInputSchema)
    .superRefine(validateUniqueNames),
  chipBonusOptions: z
    .array(chipBonusOptionInputSchema)
    .superRefine(validateUniqueNames),
  payoutTiers: z
    .array(payoutTierInputSchema)
    .superRefine(validateUniqueThresholds),
});

export type RulesetInput = z.infer<typeof rulesetInputObject>;

const rulesetObject = baseRulesetSchema.safeExtend({
  rebuyOptions: z.array(rebuyOptionSchema).superRefine(validateUniqueNames),
  addOnOptions: z.array(addOnOptionSchema).superRefine(validateUniqueNames),
  chipBonusOptions: z
    .array(chipBonusOptionSchema)
    .superRefine(validateUniqueNames),
  payoutTiers: z.array(payoutTierSchema).superRefine(validateUniqueThresholds),
});

export type Ruleset = z.infer<typeof rulesetObject>;

function validateRebuyLimit(ruleset: RulesetInput, ctx: z.RefinementCtx) {
  const hasCountedRebuys = ruleset.rebuyOptions.some(
    (option) => option.countsTowardTournamentLimit,
  );

  if (hasCountedRebuys && ruleset.rebuyLimit === 0) {
    ctx.addIssue({
      code: "custom",
      message: "Allow at least one rebuy or remove counted rebuy options",
      path: ["rebuyLimit"],
    });
  }

  if (!hasCountedRebuys && ruleset.rebuyLimit !== 0) {
    ctx.addIssue({
      code: "custom",
      message:
        "Set the rebuy limit to zero when no rebuy options count toward it",
      path: ["rebuyLimit"],
    });
  }
}

function validatePayoutThresholds(ruleset: RulesetInput, ctx: z.RefinementCtx) {
  if (ruleset.payoutTiers.length === 0) return;

  const lowestThreshold = Math.min(
    ...ruleset.payoutTiers.map((tier) => tier.minimumPlayers),
  );

  if (lowestThreshold !== ruleset.minimumPlayers) {
    ctx.addIssue({
      code: "custom",
      message: "Lowest payout threshold must equal minimum attendance",
      path: ["payoutTiers"],
    });
  }

  ruleset.payoutTiers.forEach(({ minimumPlayers }, index) => {
    if (minimumPlayers > ruleset.playerCapacity) {
      ctx.addIssue({
        code: "custom",
        message: "Minimum players cannot exceed tournament capacity",
        path: ["payoutTiers", index, "minimumPlayers"],
      });
    }
  });
}

function validatePayoutFunding(ruleset: RulesetInput, ctx: z.RefinementCtx) {
  if (ruleset.payoutTiers.length > 0) return;

  const buyInFundsPrizePool =
    ruleset.buyInAmount > ruleset.buyInVipContribution;

  const optionsFundPrizePool = [
    ...ruleset.rebuyOptions,
    ...ruleset.addOnOptions,
  ].some((option) => option.amount > option.vipContribution);

  if (buyInFundsPrizePool || optionsFundPrizePool) {
    ctx.addIssue({
      code: "custom",
      message: "Payout tiers are required when purchases fund the prize pool",
      path: ["payoutTiers"],
    });
  }
}

function validateRulesetOwnership(ruleset: Ruleset, ctx: z.RefinementCtx) {
  const collections = [
    "rebuyOptions",
    "addOnOptions",
    "chipBonusOptions",
    "payoutTiers",
  ] as const;

  for (const collection of collections) {
    ruleset[collection].forEach((child, index) => {
      if (child.rulesetId !== ruleset.id) {
        ctx.addIssue({
          code: "custom",
          message: "Record belongs to a different ruleset",
          path: [collection, index, "rulesetId"],
        });
      }
    });
  }
}

function validateRuleset(ruleset: RulesetInput, ctx: z.RefinementCtx) {
  validateRebuyLimit(ruleset, ctx);
  validatePayoutThresholds(ruleset, ctx);
  validatePayoutFunding(ruleset, ctx);
}

export const rulesetInputSchema =
  rulesetInputObject.superRefine(validateRuleset);

export const rulesetSchema = rulesetObject
  .superRefine(validateRuleset)
  .superRefine(validateRulesetOwnership);
