import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { buttonVariants } from "#/components/ui/button";
import { toast } from "#/components/ui/toast";
import * as rulesetsApi from "#/features/rulesets/api";
import { RulesetForm } from "#/features/rulesets/components/ruleset-form";
import { focusFirstError } from "#/features/rulesets/focus-first-error";
import {
  rulesetFormOptions,
  rulesetFormSchema,
  toRulesetFormValues,
} from "#/features/rulesets/form-config";
import { loadRuleset } from "#/features/rulesets/load-ruleset";
import type { Ruleset } from "#/features/rulesets/schemas";
import { useAppForm } from "#/hooks/form";

export const Route = createFileRoute("/_app/rulesets/new")({
  validateSearch: z.object({
    duplicateFrom: z.string().optional(),
  }),
  loaderDeps: ({ search }) => ({
    duplicateFrom: search.duplicateFrom,
  }),
  loader: {
    staleReloadMode: "blocking",
    handler: async ({ deps }) => {
      if (deps.duplicateFrom === undefined) {
        return null;
      }

      return loadRuleset(deps.duplicateFrom);
    },
  },
  component: RouteComponent,
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? "Duplicate ruleset | Sicktown Poker"
          : "Create ruleset | Sicktown Poker",
      },
    ],
  }),
});

function RouteComponent() {
  const source = Route.useLoaderData();

  return <RulesetCreator key={source?.id ?? "new"} source={source} />;
}

type RulesetCreatorProps = {
  source: Ruleset | null;
};

function RulesetCreator({ source }: RulesetCreatorProps) {
  const router = useRouter();

  // Keep the initial configuration while the administrator works on the draft.
  const [initial] = useState(() =>
    source
      ? {
          name: source.name,
          values: {
            ...toRulesetFormValues(source),
            name: "",
          },
        }
      : null,
  );

  const [takenName, setTakenName] = useState("");
  const [submitError, setSubmitError] = useState("");

  const form = useAppForm({
    ...rulesetFormOptions,
    defaultValues: initial?.values ?? rulesetFormOptions.defaultValues,
    onSubmitInvalid: focusFirstError,
    onSubmit: async ({ value }) => {
      setTakenName("");
      setSubmitError("");

      // TanStack Form validates the schema but retains its input values.
      const data = rulesetFormSchema.parse(value);

      let result: Awaited<ReturnType<typeof rulesetsApi.createRuleset>>;

      try {
        result = await rulesetsApi.createRuleset({ data });
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to create ruleset. Please try again.");
        return;
      }

      if (result.status === "name-taken") {
        setTakenName(data.name);
        focusFirstError();
        return;
      }

      toast.add({
        type: "success",
        title: "Ruleset created",
      });

      await router.navigate({
        to: "/rulesets/$rulesetId",
        params: { rulesetId: result.id },
        replace: true,
      });

      await router.invalidate();
    },
  });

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

        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {initial ? "Duplicate ruleset" : "Create ruleset"}
          </h1>

          {initial && (
            <p className="text-sm text-muted-foreground">
              Creating a new ruleset based on{" "}
              <strong className="font-medium text-foreground">
                {initial.name}
              </strong>
              . Changes will not affect the original.
            </p>
          )}
        </div>
      </header>

      <RulesetForm
        returnFocusRef={null}
        form={form}
        editingId={null}
        takenName={takenName}
        submitError={submitError}
        stale={false}
      />
    </div>
  );
}
