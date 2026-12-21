import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { buttonVariants } from "#/components/ui/button";
import { RulesetForm } from "#/features/rulesets/components/ruleset-form";
import { rulesetFormOptions } from "#/features/rulesets/form-config";
import { useAppForm } from "#/hooks/form";

export const Route = createFileRoute("/_app/rulesets/new")({
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Create ruleset | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const form = useAppForm(rulesetFormOptions);

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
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

        <h1 className="text-2xl font-semibold tracking-tight">
          Create ruleset
        </h1>
      </header>

      <RulesetForm form={form} />
    </div>
  );
}
