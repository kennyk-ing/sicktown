import { z } from "zod";
import { auditReasonSchema } from "#/features/audit/schemas";

export const signInSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const elevatedSignInSchema = z.strictObject({
  ...signInSchema.shape,
  reason: auditReasonSchema,
});

export type ElevatedSignInInput = z.infer<typeof elevatedSignInSchema>;
