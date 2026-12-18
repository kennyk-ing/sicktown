import { createMiddleware } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { hasPermission, type Permission } from "./permissions";
import { getCurrentSession } from "./session.server";

export const requireAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const result = await getCurrentSession();

    if (result.status === "unauthenticated") {
      setResponseStatus(401);
      throw new Error("Unauthorized");
    }

    if (result.status === "forbidden") {
      setResponseStatus(403);
      throw new Error("Forbidden");
    }

    const { user, session, assignedRoles, roles, leagueAdminElevated } = result;

    return next({
      context: {
        user,
        sessionId: session.id,
        assignedRoles,
        roles,
        leagueAdminElevated,
      },
    });
  },
);

export function requirePermission(permission: Permission) {
  return createMiddleware({
    type: "function",
  })
    .middleware([requireAuth])
    .server(async ({ next, context }) => {
      if (!hasPermission(context.roles, permission)) {
        setResponseStatus(403);
        throw new Error("Forbidden");
      }

      return next();
    });
}
