import { z } from "zod";
import { idSchema } from "#/lib/validation";

const versionSchema = z.int32().positive();

function scheduleSchema(error: string) {
  return z.date({ error }).refine((date) => date.getTime() % 60_000 === 0, {
    error: "Scheduled times must use whole minutes",
  });
}

const scheduledAtSchema = scheduleSchema(
  "A scheduled date and time are required",
);

const nameSchema = z
  .string()
  .trim()
  .max(100, "Name cannot exceed 100 characters")
  .nullable()
  .transform((value) => value || null);

const descriptionSchema = z
  .string()
  .trim()
  .nullable()
  .transform((value) => value || null);

export const tournamentReasonSchema = z
  .string()
  .trim()
  .max(500, "Reason cannot exceed 500 characters")
  .nullish()
  .transform((value) => value || null);

// Drafts may be incomplete.
export const createTournamentSchema = z.strictObject({
  name: nameSchema.default(null),
  description: descriptionSchema.default(null),
  scheduledAt: scheduledAtSchema.nullable().default(null),
  rulesetId: idSchema.nullable().default(null),
});

export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;

// Updates replace the editable fields of an existing tournament.
export const updateTournamentSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  name: nameSchema,
  description: descriptionSchema,
  scheduledAt: scheduledAtSchema.nullable(),
  rulesetId: idSchema.nullable(),
  reason: tournamentReasonSchema,
  confirmSchedule: z.boolean().optional(),
});

export type UpdateTournamentInput = z.infer<typeof updateTournamentSchema>;

// Validate the stored configuration before publishing or saving
// changes to an already published tournament.
export const publicationRequirementsSchema = z.object({
  scheduledAt: scheduledAtSchema,
  rulesetId: z.uuid({ error: "A ruleset is required" }),
});

const actionFields = {
  id: idSchema,
  version: versionSchema,
  reason: tournamentReasonSchema,
};

export const tournamentActionSchema = z.discriminatedUnion("action", [
  z.strictObject({
    ...actionFields,
    action: z.literal("publish"),
    confirmSchedule: z.boolean().optional(),
  }),
  z.strictObject({
    ...actionFields,
    action: z.literal("postpone"),
  }),
  z.strictObject({
    ...actionFields,
    action: z.literal("reschedule"),
    scheduledAt: scheduleSchema("A new scheduled date and time are required"),
    confirmSchedule: z.boolean().optional(),
  }),
  z.strictObject({
    ...actionFields,
    action: z.literal("cancel"),
  }),
]);

export type TournamentActionInput = z.infer<typeof tournamentActionSchema>;

export type TournamentAction = TournamentActionInput["action"];

export const deleteTournamentSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});

export type DeleteTournamentInput = z.infer<typeof deleteTournamentSchema>;
