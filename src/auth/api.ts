import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth } from "./auth.server";
import { parseRoles } from "./roles";

export const getCurrentUser = createServerFn({
  method: "GET",
}).handler(async () => {
  const session = await auth.api.getSession({
    headers: getRequestHeaders(),
  });

  if (!session) {
    return null;
  }

  const { user } = session;
  const roles = parseRoles(user.role);

  if (user.banned || !roles) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    roles,
  };
});
