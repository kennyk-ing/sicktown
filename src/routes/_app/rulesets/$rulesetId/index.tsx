import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { buttonVariants } from "#/components/ui/button";
import { RulesetActions } from "#/features/rulesets/components/ruleset-actions";
import { RulesetDetails } from "#/features/rulesets/components/ruleset-details";
import { RulesetStatus } from "#/features/rulesets/components/ruleset-status";
import { loadRuleset } from "#/features/rulesets/load-ruleset";

export const Route = createFileRoute("/_app/rulesets/$rulesetId/")({
  loader: ({ params }) => loadRuleset(params.rulesetId),
  component: RouteComponent,
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `${loaderData.name} | Sicktown Poker`
          : "Ruleset | Sicktown Poker",
      },
    ],
  }),
});

function RouteComponent() {
  const ruleset = Route.useLoaderData();

  return (
    <div className="flex flex-col gap-6">
      <header className="space-y-4">
        <Link
          to="/rulesets"
          className={cn(
            buttonVariants({
              variant: "ghost",
              size: "sm",
            }),
          )}
        >
          <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
          Back to rulesets
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="wrap-break-word text-2xl font-semibold tracking-tight">
                {ruleset.name}
              </h1>

              <RulesetStatus
                lockedAt={ruleset.lockedAt}
                retiredAt={ruleset.retiredAt}
              />
            </div>

            {ruleset.description && (
              <p className="text-muted-foreground">{ruleset.description}</p>
            )}
          </div>

          <RulesetActions
            key={`${ruleset.id}-${ruleset.version}`}
            rulesetId={ruleset.id}
            name={ruleset.name}
            version={ruleset.version}
            locked={ruleset.lockedAt !== null}
            retired={ruleset.retiredAt !== null}
          />
        </div>
      </header>

      <RulesetDetails ruleset={ruleset} />
    </div>
  );
}
