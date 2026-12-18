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

  const leagueAdminElevated =
    assignedRoles.siteAdmin && session.leagueAdminElevated === true;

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
