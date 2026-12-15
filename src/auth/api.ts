import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { findPlayerIdByUserId } from "#/features/players/service.server";
import { auth } from "./auth.server";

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

  const canAccessLeague =
    !user.banned &&
    (user.role === "admin" ||
      (user.role === "user" && (await findPlayerIdByUserId(user.id)) !== null));

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    canAccessLeague,
  };
});
