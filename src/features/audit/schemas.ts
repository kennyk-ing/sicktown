import { z } from "zod";
import { roleSchema } from "#/auth/roles";
import { idSchema } from "#/lib/validation";

export const auditReasonSchema = z
  .string()
  .trim()
  .min(1, "A reason is required")
  .max(500, "Reason cannot exceed 500 characters");

const auditFields = {
  actorId: z.string().min(1),
  targetId: z.string().min(1),
};

const roleSnapshotSchema = z.strictObject({
  role: roleSchema,
});

export const auditEntrySchema = z
  .discriminatedUnion("action", [
    z.strictObject({
      ...auditFields,
      action: z.literal("roleChanged"),
      previousValue: roleSnapshotSchema,
      newValue: roleSnapshotSchema,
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
      action: z.enum(["playerBanned", "playerReinstated"]),
      actorId: auditFields.actorId,
      targetPlayerId: idSchema,
      reason: auditReasonSchema,
    }),
  ])
  .refine(
    (entry) =>
      entry.action !== "roleChanged" ||
      entry.previousValue.role !== entry.newValue.role,
    {
      error: "The new role must differ from the previous role",
      path: ["newValue", "role"],
    },
  );

export type AuditEntry = z.infer<typeof auditEntrySchema>;
