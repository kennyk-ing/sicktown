import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { BookOpenIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import { buttonVariants } from "#/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty";
import * as rulesetsApi from "#/features/rulesets/api";
import { RulesetStatus } from "#/features/rulesets/components/ruleset-status";

export const Route = createFileRoute("/_app/rulesets/")({
  component: RouteComponent,
  loader: () => rulesetsApi.listRulesets(),
  head: () => ({
    meta: [{ title: "Rulesets | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const rulesets = Route.useLoaderData();

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Rulesets</h1>

        <Link
          to="/rulesets/new"
          className={cn(
            buttonVariants({
              className: "min-h-11 px-4",
            }),
          )}
        >
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          Create ruleset
        </Link>
      </header>

      {rulesets.length > 0 ? (
        // biome-ignore lint/a11y/useSemanticElements: Required for Safari list accessibility.
        // biome-ignore lint/a11y/noRedundantRoles: Tailwind Preflight removes list markers.
        <ul role="list" className="divide-y overflow-hidden rounded-lg border">
          {rulesets.map((ruleset) => (
            <li key={ruleset.id}>
              <Link
                to="/rulesets/$rulesetId"
                params={{ rulesetId: ruleset.id }}
                className="flex min-h-14 items-center gap-4 px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="wrap-break-word font-medium">
                      {ruleset.name}
                    </span>
                    <RulesetStatus
                      lockedAt={ruleset.lockedAt}
                      retiredAt={ruleset.retiredAt}
                    />
                  </div>

                  {ruleset.description && (
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {ruleset.description}
                    </p>
                  )}
                </div>

                <span className="shrink-0 text-sm tabular-nums">
                  ${ruleset.buyIn.amount}
                </span>

                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpenIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No rulesets yet</EmptyTitle>
            <EmptyDescription>
              Rulesets define tournament costs, chip amounts, attendance
              requirements and payouts.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}
