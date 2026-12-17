import { createFileRoute, Link } from "@tanstack/react-router";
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
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Access denied | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  return (
    <Empty className="min-h-64">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ShieldAlertIcon aria-hidden="true" />
        </EmptyMedia>

        <EmptyTitle>Access denied</EmptyTitle>

        <EmptyDescription>
          You do not have permission to access this page.
        </EmptyDescription>
      </EmptyHeader>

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
    </Empty>
  );
}
