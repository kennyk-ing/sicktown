import { createInsertSchema } from "drizzle-orm/zod";
import type { z } from "zod";
import { players } from "#/db/schema";

export const createPlayerSchema = createInsertSchema(players, {
  firstName: (schema) => schema.trim().min(1, "First name is required"),
  lastName: (schema) => schema.trim().min(1, "Last name is required"),
}).pick({
  firstName: true,
  lastName: true,
});

export type CreatePlayerInput = z.infer<typeof createPlayerSchema>;
