import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { useState } from "react";
import { buttonVariants } from "#/components/ui/button";
import { toast } from "#/components/ui/toast";
import * as rulesetsApi from "#/features/rulesets/api";
import { RulesetForm } from "#/features/rulesets/components/ruleset-form";
import {
  rulesetFormOptions,
  rulesetFormSchema,
} from "#/features/rulesets/form-config";
import { useAppForm } from "#/hooks/form";

export const Route = createFileRoute("/_app/rulesets/new")({
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Create ruleset | Sicktown Poker" }],
  }),
});

function focusFirstError() {
  // Wait for validation messages to render and the fieldset to be enabled.
  requestAnimationFrame(() => {
    const form = document.getElementById("ruleset-form");

    const firstError = form?.querySelector<HTMLElement>(
      '[aria-invalid="true"]:not(:disabled), [data-slot="field-error"][tabindex="-1"]',
    );

    firstError?.focus();
  });
}

function RouteComponent() {
  const router = useRouter();

  const [takenName, setTakenName] = useState("");
  const [submitError, setSubmitError] = useState("");

  const form = useAppForm({
    ...rulesetFormOptions,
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

      await router.invalidate();

      await router.navigate({
        to: "/rulesets/$rulesetId",
        params: { rulesetId: result.id },
        replace: true,
      });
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

        <h1 className="text-2xl font-semibold tracking-tight">
          Create ruleset
        </h1>
      </header>

      <RulesetForm
        form={form}
        takenName={takenName}
        submitError={submitError}
      />
    </div>
  );
}
