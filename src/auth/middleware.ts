import { createMiddleware } from "@tanstack/react-start";
import {
  getRequestHeaders,
  setResponseStatus,
} from "@tanstack/react-start/server";
import { auth } from "./auth.server";
import { hasPermission, type Permission } from "./permissions";
import { parseRoles } from "./roles";

export const requireAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const session = await auth.api.getSession({
      headers: getRequestHeaders(),
    });

    if (!session) {
      setResponseStatus(401);
      throw new Error("Unauthorized");
    }

    const { user } = session;
    const roles = parseRoles(user.role);

    if (user.banned || !roles) {
      setResponseStatus(403);
      throw new Error("Forbidden");
    }

    return next({
      context: { user, roles },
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

export const requireAdmin = createMiddleware({
  type: "function",
})
  .middleware([requireAuth])
  .server(async ({ next, context }) => {
    if (context.user.role !== "admin") {
      setResponseStatus(403);
      throw new Error("Forbidden");
    }

    return next();
  });
