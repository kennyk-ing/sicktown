import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth } from "./auth.server";
import { parseRoles, type Roles } from "./roles";

export async function getCurrentSession() {
  const result = await auth.api.getSession({
    headers: getRequestHeaders(),
  });

  if (!result) {
    return { status: "unauthenticated" } as const;
  }

  const { user, session } = result;
  const assignedRoles = parseRoles(user.role);

  if (user.banned || !assignedRoles) {
    return { status: "forbidden" } as const;
  }

  // An elevated session must lose its additional privileges
  // immediately if the user's site administrator role is removed.
  const leagueAdminElevated =
    assignedRoles.siteAdmin && session.leagueAdminElevated;

  const roles: Roles = leagueAdminElevated
    ? { ...assignedRoles, leagueRole: "leagueAdmin" }
    : assignedRoles;

  return {
    status: "authenticated",
    user,
    session,
    assignedRoles,
    roles,
    leagueAdminElevated,
  } as const;
}
