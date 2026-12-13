import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { RouteError } from "#/components/route-error";
import { RouteLoading } from "#/components/route-loading";
import { RouteNotFound } from "#/components/route-not-found";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: RouteLoading,
    defaultNotFoundComponent: RouteNotFound,
    defaultErrorComponent: RouteError,
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
