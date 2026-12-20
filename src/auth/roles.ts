import { z } from "zod";

export const roleSchema = z.enum([
  "user",
  "scorekeeper",
  "tournamentDirector",
  "admin",
]);

export type Role = z.infer<typeof roleSchema>;

export const roleDetails = {
  user: {
    label: "User",
    description: "Standard access for league players.",
  },
  scorekeeper: {
    label: "Scorekeeper",
    description: "Records tournament results and player activity.",
  },
  tournamentDirector: {
    label: "Tournament director",
    description: "Manages tournaments and creates player profiles.",
  },
  admin: {
    label: "Administrator",
    description: "Full access to league settings, players and user accounts.",
  },
} satisfies Record<Role, { label: string; description: string }>;
