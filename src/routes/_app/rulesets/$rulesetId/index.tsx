import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { buttonVariants } from "#/components/ui/button";
import * as rulesetsApi from "#/features/rulesets/api";
import { RulesetDetails } from "#/features/rulesets/components/ruleset-details";
import { RulesetStatus } from "#/features/rulesets/components/ruleset-status";
import { idSchema } from "#/lib/validation";

export const Route = createFileRoute("/_app/rulesets/$rulesetId/")({
  loader: async ({ params }) => {
    const parsedId = idSchema.safeParse(params.rulesetId);

    if (!parsedId.success) {
      throw notFound();
    }

    const ruleset = await rulesetsApi.findRulesetById({
      data: parsedId.data,
    });

    if (!ruleset) {
      throw notFound();
    }

    return ruleset;
  },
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

        <div className="space-y-1">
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
      </header>

      <RulesetDetails ruleset={ruleset} />
    </div>
  );
}
