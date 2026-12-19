import { z } from "zod";
import { leagueRoleSchema } from "#/auth/roles";

export const auditReasonSchema = z
  .string()
  .trim()
  .min(1, "A reason is required")
  .max(500, "Reason cannot exceed 500 characters");

const auditFields = {
  actorId: z.string().min(1),
  targetId: z.string().min(1),
  elevated: z.boolean(),
};

const leagueRoleSnapshotSchema = z.strictObject({
  leagueRole: leagueRoleSchema.nullable(),
});

export const auditEntrySchema = z
  .discriminatedUnion("action", [
    z.strictObject({
      ...auditFields,
      action: z.literal("elevationEnabled"),
      elevated: z.literal(false),
      reason: auditReasonSchema,
      newValue: z.strictObject({
        expiresAt: z.iso.datetime(),
      }),
    }),

    z.strictObject({
      ...auditFields,
      action: z.literal("elevationDisabled"),
      elevated: z.literal(true),
    }),

    z.strictObject({
      ...auditFields,
      action: z.literal("leagueRoleChanged"),
      previousValue: leagueRoleSnapshotSchema,
      newValue: leagueRoleSnapshotSchema,
      reason: auditReasonSchema.optional(),
    }),

    z.strictObject({
      ...auditFields,
      action: z.literal("accountSuspended"),
      reason: auditReasonSchema,
    }),

    z.strictObject({
      ...auditFields,
      action: z.literal("accountRestored"),
      reason: auditReasonSchema.optional(),
    }),

    z.strictObject({
      ...auditFields,
      action: z.literal("sessionsRevoked"),
      reason: auditReasonSchema.optional(),
    }),
  ])
  .refine(
    (entry) => {
      if (
        entry.action === "elevationEnabled" ||
        entry.action === "elevationDisabled"
      ) {
        return entry.actorId === entry.targetId;
      }

      return true;
    },
    {
      error: "Elevation changes must target the acting user",
      path: ["targetId"],
    },
  )
  .refine(
    (entry) => {
      if (
        entry.action === "leagueRoleChanged" &&
        entry.elevated &&
        entry.actorId === entry.targetId
      ) {
        return entry.reason !== undefined;
      }

      return true;
    },
    {
      error: "A reason is required when changing your own role while elevated",
      path: ["reason"],
    },
  )
  .refine(
    (entry) => {
      if (entry.action === "leagueRoleChanged") {
        return entry.previousValue.leagueRole !== entry.newValue.leagueRole;
      }

      return true;
    },
    {
      error: "The new league role must differ from the previous role",
      path: ["newValue", "leagueRole"],
    },
  );

export type AuditEntry = z.infer<typeof auditEntrySchema>;
