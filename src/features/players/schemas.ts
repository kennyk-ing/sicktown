import { z } from "zod";
import { roleSchema } from "#/auth/roles";
import type { Player as DbPlayer } from "#/db/schema";
import { auditReasonSchema } from "#/features/audit/schemas";
import { idSchema } from "#/lib/validation";

export const playerSchema = z.toZod<Omit<DbPlayer, "userId" | "bannedAt">>()(
  z.object({
    id: idSchema,
    firstName: z.string().trim().min(1, "First name is required"),
    lastName: z.string().trim().min(1, "Last name is required"),
    isActive: z.boolean(),
    createdAt: z.date(),
    updatedAt: z.date(),
  }),
);
export type Player = z.infer<typeof playerSchema>;

export const createPlayerSchema = playerSchema.pick({
  firstName: true,
  lastName: true,
});
export type CreatePlayerInput = z.infer<typeof createPlayerSchema>;

export const updatePlayerSchema = playerSchema.pick({
  id: true,
  firstName: true,
  lastName: true,
  isActive: true,
});
export type UpdatePlayerInput = z.infer<typeof updatePlayerSchema>;

export const setPlayerBannedSchema = z.strictObject({
  playerId: idSchema,
  banned: z.boolean(),
  reason: auditReasonSchema,
});
export type SetPlayerBannedInput = z.infer<typeof setPlayerBannedSchema>;

export const setPlayerAccountSuspendedSchema = z.discriminatedUnion(
  "suspended",
  [
    z.object({
      playerId: idSchema,
      suspended: z.literal(true),
      reason: auditReasonSchema,
    }),
    z.object({
      playerId: idSchema,
      suspended: z.literal(false),
    }),
  ],
);

export type SetPlayerAccountSuspendedInput = z.infer<
  typeof setPlayerAccountSuspendedSchema
>;

export const changePlayerAccountRoleSchema = z
  .object({
    playerId: idSchema,
    expectedRole: roleSchema,
    newRole: roleSchema,
  })
  .refine((input) => input.expectedRole !== input.newRole, {
    error: "Select a different role",
    path: ["newRole"],
  });

export type ChangePlayerAccountRoleInput = z.infer<
  typeof changePlayerAccountRoleSchema
>;
