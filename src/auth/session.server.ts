import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth } from "./auth.server";
import { parseRoles } from "./roles";

export async function getCurrentSession() {
  const result = await auth.api.getSession({
    headers: getRequestHeaders(),
  });

  if (!result) {
    return { status: "unauthenticated" } as const;
  }

  const { user, session } = result;
  const roles = parseRoles(user.role);

  if (user.banned || !roles) {
    return { status: "forbidden" } as const;
  }

  return {
    status: "authenticated",
    user,
    session,
    roles,
  } as const;
}
