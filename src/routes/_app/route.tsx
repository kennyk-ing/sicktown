import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app")({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({
        to: "/login",
        replace: true,
      });
    }

    if (!context.user.canAccessLeague) {
      throw redirect({
        to: "/access-denied",
        replace: true,
      });
    }

    return { user: context.user };
  },
  component: Outlet,
});
