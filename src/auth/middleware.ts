import { createMiddleware } from "@tanstack/react-start";
import {
  getRequestHeaders,
  setResponseStatus,
} from "@tanstack/react-start/server";
import { findPlayerIdByUserId } from "#/features/players/service.server";
import { auth } from "./auth.server";

export const requireAuth = createMiddleware({
  type: "function",
}).server(async ({ next }) => {
  const session = await auth.api.getSession({
    headers: getRequestHeaders(),
  });

  if (!session) {
    setResponseStatus(401);
    throw new Error("Unauthorized");
  }

  const { user } = session;

  if (user.banned || (user.role !== "user" && user.role !== "admin")) {
    setResponseStatus(403);
    throw new Error("Forbidden");
  }

  return next({
    context: { user },
  });
});

export const requireLeagueAccess = createMiddleware({
  type: "function",
})
  .middleware([requireAuth])
  .server(async ({ next, context }) => {
    const playerId = await findPlayerIdByUserId(context.user.id);

    if (context.user.role !== "admin" && !playerId) {
      setResponseStatus(403);
      throw new Error("Forbidden");
    }

    return next({
      context: { playerId },
    });
  });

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
