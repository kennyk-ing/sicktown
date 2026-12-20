import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { hasPermission } from "#/auth/permissions";

export const Route = createFileRoute("/_app/rulesets")({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.user.role, { ruleset: ["manage"] })) {
      throw redirect({
        to: "/access-denied",
        replace: true,
      });
    }
  },
  component: Outlet,
});
