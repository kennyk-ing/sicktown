import { z } from "zod";
import { auditReasonSchema } from "#/features/audit/schemas";

const passwordSchema = z.string().min(1, "Password is required");

export const signInSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: passwordSchema,
});

export const enableElevationSchema = z.strictObject({
  password: passwordSchema,
  reason: auditReasonSchema,
});

export type EnableElevationInput = z.infer<typeof enableElevationSchema>;
