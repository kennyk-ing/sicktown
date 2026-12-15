import { z } from "zod";
import type { Player as DbPlayer } from "#/db/schema";
import { idSchema } from "#/lib/validation";

export const playerSchema = z.toZod<Omit<DbPlayer, "userId">>()(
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

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));

export const createPlayerSchema = playerSchema
  .pick({
    firstName: true,
    lastName: true,
  })
  .extend({
    email: z
      .string()
      .trim()
      .pipe(
        z.union([z.literal(""), emailSchema], {
          error: "Enter a valid email address",
        }),
      )
      .optional(),
  });

export type CreatePlayerInput = z.infer<typeof createPlayerSchema>;

export const updatePlayerSchema = playerSchema.pick({
  id: true,
  firstName: true,
  lastName: true,
  isActive: true,
});

export type UpdatePlayerInput = z.infer<typeof updatePlayerSchema>;

export const provisionPlayerAccountSchema = z.object({
  playerId: idSchema,
  email: emailSchema,
});

export type ProvisionPlayerAccountInput = z.infer<
  typeof provisionPlayerAccountSchema
>;

export const setPlayerAccountSuspendedSchema = z.object({
  playerId: idSchema,
  suspended: z.boolean(),
});

export type SetPlayerAccountSuspendedInput = z.infer<
  typeof setPlayerAccountSuspendedSchema
>;
