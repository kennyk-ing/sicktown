import { z } from "zod";

export const roleSchema = z.enum([
  "user",
  "admin",
  "leagueAdmin",
  "tournamentDirector",
  "scorekeeper",
]);

export type Role = z.infer<typeof roleSchema>;

export const leagueRoleSchema = roleSchema.exclude(["user", "admin"]);

export type LeagueRole = z.infer<typeof leagueRoleSchema>;

export const rolesSchema = z.object({
  siteAdmin: z.boolean(),
  leagueRole: leagueRoleSchema.nullable(),
});

export type Roles = z.infer<typeof rolesSchema>;

// Translate BetterAuth roles to applications Roles object
export function parseRoles(value: string | null | undefined): Roles | null {
  if (!value) {
    return null;
  }

  const roles: Roles = {
    siteAdmin: false,
    leagueRole: null,
  };

  if (value === "user") {
    return roles;
  }

  for (const role of value.split(",")) {
    if (role === "admin") {
      if (roles.siteAdmin) {
        return null;
      }

      roles.siteAdmin = true;
      continue;
    }

    const result = leagueRoleSchema.safeParse(role);

    if (!result.success || roles.leagueRole !== null) {
      return null;
    }

    roles.leagueRole = result.data;
  }

  return roles;
}

// Translate applications Roles object to BetterAuth roles
export function toBetterAuthRoles(roles: Roles): Role[] {
  const result: Role[] = [];

  if (roles.siteAdmin) {
    result.push("admin");
  }

  if (roles.leagueRole) {
    result.push(roles.leagueRole);
  }

  return result.length > 0 ? result : ["user"];
}
