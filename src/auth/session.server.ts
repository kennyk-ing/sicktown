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

  // Elevation expires independently of Better Auth's rolling session.
  // Always require current site administrator privileges, even when
  // the session contains an unexpired elevation timestamp.
  const leagueAdminElevated =
    assignedRoles.siteAdmin &&
    session.leagueAdminElevatedUntil != null &&
    session.leagueAdminElevatedUntil.getTime() > Date.now();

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
