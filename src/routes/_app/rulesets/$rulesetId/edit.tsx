import {
  createFileRoute,
  Link,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { useState } from "react";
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

export const Route = createFileRoute("/_app/rulesets/$rulesetId/edit")({
  loader: {
    // Initialize the editor with the latest saved configuration.
    staleReloadMode: "blocking",
    handler: async ({ params }) => {
      const ruleset = await loadRuleset(params.rulesetId);

      if (ruleset.lockedAt || ruleset.retiredAt) {
        throw redirect({
          to: "/rulesets/$rulesetId",
          params: { rulesetId: ruleset.id },
          replace: true,
        });
      }

      return ruleset;
    },
  },
  component: RouteComponent,
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `Edit ${loaderData.name} | Sicktown Poker`
          : "Edit ruleset | Sicktown Poker",
      },
    ],
  }),
});

function RouteComponent() {
  const ruleset = Route.useLoaderData();

  return <RulesetEditor key={ruleset.id} ruleset={ruleset} />;
}

type RulesetEditorProps = {
  ruleset: Ruleset;
};

function RulesetEditor({ ruleset }: RulesetEditorProps) {
  const router = useRouter();

  // Keep the original version with the draft, even if loader data refreshes.
  const [original] = useState(() => ({
    id: ruleset.id,
    version: ruleset.version,
    values: toRulesetFormValues(ruleset),
  }));

  const [takenName, setTakenName] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [stale, setStale] = useState(false);

  const form = useAppForm({
    ...rulesetFormOptions,
    defaultValues: original.values,
    onSubmitInvalid: focusFirstError,
    onSubmit: async ({ value }) => {
      if (stale) return;

      setTakenName("");
      setSubmitError("");

      const data = {
        ...rulesetFormSchema.parse(value),
        id: original.id,
        version: original.version,
      };

      let result: Awaited<ReturnType<typeof rulesetsApi.updateRuleset>>;

      try {
        result = await rulesetsApi.updateRuleset({ data });
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to update ruleset. Please try again.");
        return;
      }

      switch (result.status) {
        case "name-taken":
          setTakenName(data.name);
          focusFirstError();
          return;

        case "stale":
          setStale(true);
          return;

        case "locked":
          setSubmitError(
            "This ruleset has been locked and can no longer be edited.",
          );
          return;

        case "retired":
          setSubmitError(
            "This ruleset has been retired. Restore it before editing.",
          );
          return;

        case "not-found":
          setSubmitError("This ruleset no longer exists.");
          return;

        case "updated":
          toast.add({
            type: "success",
            title: "Ruleset updated",
          });
          break;

        case "unchanged":
          break;
      }

      await router.invalidate();

      await router.navigate({
        to: "/rulesets/$rulesetId",
        params: { rulesetId: original.id },
        replace: true,
      });
    },
  });

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <header className="space-y-4">
        <Link
          to="/rulesets/$rulesetId"
          params={{ rulesetId: original.id }}
          className={cn(
            buttonVariants({
              variant: "ghost",
              size: "sm",
            }),
          )}
        >
          <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
          Back to ruleset
        </Link>

        <h1 className="text-2xl font-semibold tracking-tight">Edit ruleset</h1>
      </header>

      <RulesetForm
        form={form}
        editingId={original.id}
        takenName={takenName}
        submitError={submitError}
        stale={stale}
      />
    </div>
  );
}
