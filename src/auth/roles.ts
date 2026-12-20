import { z } from "zod";

export const roleSchema = z.enum([
  "user",
  "scorekeeper",
  "tournamentDirector",
  "admin",
]);

export type Role = z.infer<typeof roleSchema>;
