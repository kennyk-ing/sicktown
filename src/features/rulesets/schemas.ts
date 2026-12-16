import { z } from "zod";
import type { TournamentRuleset as DbTournamentRuleset } from "#/db/schema";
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
