import { createInsertSchema } from "drizzle-orm/zod";
import type { z } from "zod";
import { players } from "#/db/schema";

export const createPlayerSchema = createInsertSchema(players, {
  firstName: (schema) => schema.trim().min(1),
  lastName: (schema) => schema.trim().min(1),
}).pick({
  firstName: true,
  lastName: true,
});

export type CreatePlayerInput = z.infer<typeof createPlayerSchema>;
