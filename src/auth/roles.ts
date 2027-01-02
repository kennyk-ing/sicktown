import { z } from "zod";

export const roleSchema = z.enum(["user", "admin"]);

export type Role = z.infer<typeof roleSchema>;

export const roleDetails = {
  user: {
    label: "User",
    description: "Standard access for league players.",
  },
  admin: {
    label: "Administrator",
    description: "Full access to league settings, players and user accounts.",
  },
} satisfies Record<Role, { label: string; description: string }>;
