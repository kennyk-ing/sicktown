import { z } from "zod";
import type {
  RulesetAddOnType as DbAddOnType,
  RulesetChipBonusType as DbChipBonusType,
  RulesetPayoutTier as DbPayoutTier,
  RulesetRebuyType as DbRebuyType,
  TournamentRuleset as DbTournamentRuleset,
} from "#/db/schema";
import { idSchema } from "#/lib/validation";

export const rulesetSettingsSchema = z
  .strictObject({
    name: z.string().trim().min(1, "Ruleset name is required"),
    description: z.string().trim().nullable().default(null),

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
  });

export const tournamentRulesetSchema = z.toZod<DbTournamentRuleset>()(
  rulesetSettingsSchema.safeExtend({
    id: idSchema,
    lockedAt: z.date().nullable(),
    retiredAt: z.date().nullable(),
    createdAt: z.date(),
    updatedAt: z.date(),
  }),
);

export type TournamentRuleset = z.infer<typeof tournamentRulesetSchema>;

// Rebuys and add-ons share the same pricing and chip requirements.
const chipPurchaseSchema = z
  .strictObject({
    name: z.string().trim().min(1, "Name is required"),
    description: z.string().trim().nullable().default(null),

    amount: z.int32().nonnegative(),
    vipContribution: z.int32().nonnegative(),
    chips: z.int32().positive(),
  })
  .refine((purchase) => purchase.vipContribution <= purchase.amount, {
    error: "VIP contribution cannot exceed the purchase amount",
    path: ["vipContribution"],
  });

export const rebuyTypeSettingsSchema = chipPurchaseSchema.safeExtend({
  countsTowardTournamentLimit: z.boolean(),
  countsTowardSeasonLimit: z.boolean(),
});

export const addOnTypeSettingsSchema = chipPurchaseSchema;

// Database fields shared by all ruleset child tables.
const childFields = {
  id: idSchema,
  rulesetId: idSchema,
  createdAt: z.date(),
  updatedAt: z.date(),
};

export const rebuyTypeSchema = z.toZod<DbRebuyType>()(
  rebuyTypeSettingsSchema.safeExtend(childFields),
);

export type RebuyType = z.infer<typeof rebuyTypeSchema>;

export const addOnTypeSchema = z.toZod<DbAddOnType>()(
  addOnTypeSettingsSchema.safeExtend(childFields),
);

export type AddOnType = z.infer<typeof addOnTypeSchema>;

export const chipBonusSettingsSchema = z.strictObject({
  name: z.string().trim().min(1, "Bonus name is required"),
  chips: z.int32().positive(),
});

export const chipBonusTypeSchema = z.toZod<DbChipBonusType>()(
  chipBonusSettingsSchema.safeExtend(childFields),
);

export type ChipBonusType = z.infer<typeof chipBonusTypeSchema>;

const fullPayout = 10_000; // 100% in basis points.

const payoutSharesSchema = z
  .array(z.int32().positive().max(fullPayout))
  .min(1, "At least one place must be paid")
  .refine(
    (shares) => shares.reduce((sum, share) => sum + share, 0) === fullPayout,
    "Payouts must total 100%",
  );

export const payoutTierSettingsSchema = z
  .strictObject({
    minimumPlayers: z.int32().min(2, "Require at least two players"),
    payoutBasisPoints: payoutSharesSchema,
  })
  .refine((tier) => tier.payoutBasisPoints.length <= tier.minimumPlayers, {
    error: "Paid places cannot exceed minimum attendance",
    path: ["payoutBasisPoints"],
  });

export const payoutTierSchema = z.toZod<DbPayoutTier>()(
  payoutTierSettingsSchema.safeExtend(childFields),
);

export type PayoutTier = z.infer<typeof payoutTierSchema>;
