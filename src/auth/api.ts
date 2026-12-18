import { createServerFn } from "@tanstack/react-start";
import { getCurrentSession } from "./session.server";

export const getCurrentUser = createServerFn({
  method: "GET",
}).handler(async () => {
  const result = await getCurrentSession();

  if (result.status !== "authenticated") {
    return null;
  }

  const { user, assignedRoles, roles, leagueAdminElevated } = result;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    assignedRoles,
    roles,
    leagueAdminElevated,
  };
});
