import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ShieldAlertIcon } from "lucide-react";
import { buttonVariants } from "#/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty";

export const Route = createFileRoute("/access-denied")({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({ to: "/login", replace: true });
    }

    return { user: context.user };
  },
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Access denied | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const { user } = Route.useRouteContext();

  return (
    <Empty className="min-h-64">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ShieldAlertIcon aria-hidden="true" />
        </EmptyMedia>

        <EmptyTitle>Access denied</EmptyTitle>

        <EmptyDescription>
          {user.canAccessLeague
            ? "You do not have permission to access this page."
            : "Your account does not currently have league access. Contact an administrator for assistance."}
        </EmptyDescription>
      </EmptyHeader>

      {user.canAccessLeague && (
        <EmptyContent>
          <Link
            to="/"
            className={buttonVariants({
              variant: "outline",
              className: "min-h-11 px-4",
            })}
          >
            Return home
          </Link>
        </EmptyContent>
      )}
    </Empty>
  );
}
