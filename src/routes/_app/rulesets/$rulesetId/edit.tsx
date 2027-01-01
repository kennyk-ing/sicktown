import {
  createFileRoute,
  Link,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmDialog } from "#/components/confirm-dialog";
import { buttonVariants } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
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
import type { Ruleset, UpdateRulesetInput } from "#/features/rulesets/schemas";
import { useAppForm } from "#/hooks/form";
import { formatLeagueDateTime } from "#/lib/league-time";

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

// Derive the response from the server function so the editor stays
// synchronized with the service's possible outcomes.
type UpdateResult = Awaited<ReturnType<typeof rulesetsApi.updateRuleset>>;

// Only confirmation responses contain the affected tournament list.
type ConfirmationRequired = Extract<
  UpdateResult,
  { status: "confirmation-required" }
>;

type PendingUpdate = {
  data: UpdateRulesetInput;
  tournaments: ConfirmationRequired["tournaments"];
};

function RulesetEditor({ ruleset }: RulesetEditorProps) {
  const router = useRouter();
  const returnFocusRef = useRef<HTMLButtonElement>(null);

  // Keep the original version with the draft, even if loader data refreshes.
  const [original] = useState(() => ({
    id: ruleset.id,
    version: ruleset.version,
    values: toRulesetFormValues(ruleset),
  }));

  const [takenName, setTakenName] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [stale, setStale] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<PendingUpdate | null>(
    null,
  );

  async function returnToDetails() {
    await router.invalidate();

    await router.navigate({
      to: "/rulesets/$rulesetId",
      params: { rulesetId: original.id },
      replace: true,
    });
  }

  // Both the initial save and confirmed retry use the same server
  // function and must handle the same validation and conflict errors.
  function getUpdateError(result: UpdateResult, name: string) {
    switch (result.status) {
      case "name-taken":
        setTakenName(name);
        return "A ruleset with this name already exists";

      case "stale":
        setStale(true);
        return "This ruleset has changed since you opened it.";

      case "locked":
        return "This ruleset has been locked and can no longer be edited.";

      case "retired":
        return "This ruleset has been retired. Restore it before editing.";

      case "not-found":
        return "This ruleset no longer exists.";

      case "tournament-ineligible":
        return "This ruleset is assigned to a standalone tournament. Purchases that fund its prize pool require payout tiers.";

      default:
        return null;
    }
  }

  async function confirmUpdate(formData: FormData) {
    if (!pendingUpdate) {
      return {
        success: false,
        error: "There are no pending changes to confirm.",
      } as const;
    }

    const reason = formData.get("reason");

    const result = await rulesetsApi.updateRuleset({
      data: {
        ...pendingUpdate.data,
        confirmedTournamentIds: pendingUpdate.tournaments.map(
          (tournament) => tournament.id,
        ),
        reason: typeof reason === "string" ? reason : null,
      },
    });

    if (result.status === "confirmation-required") {
      // Keep the dialog open and preserve the administrator's reason
      // while they review the updated tournament list.
      setPendingUpdate({
        data: pendingUpdate.data,
        tournaments: result.tournaments,
      });

      return {
        success: false,
        error:
          "Additional tournaments are affected. Review the updated list before applying these changes.",
      } as const;
    }

    const error = getUpdateError(result, pendingUpdate.data.name);

    if (error) {
      return { success: false, error } as const;
    }

    if (result.status !== "updated" && result.status !== "unchanged") {
      return {
        success: false,
        error: "Unable to confirm the ruleset changes. Please try again.",
      } as const;
    }

    await returnToDetails();

    // ConfirmDialog provides its own success notification.
    return { success: true } as const;
  }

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

      let result: UpdateResult;

      try {
        result = await rulesetsApi.updateRuleset({ data });
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to update ruleset. Please try again.");
        return;
      }

      if (result.status === "confirmation-required") {
        // Keep the exact validated submission that produced the warning.
        // Cancelling the dialog leaves the form's unsaved values intact.
        setPendingUpdate({
          data,
          tournaments: result.tournaments,
        });

        return;
      }

      const error = getUpdateError(result, data.name);

      if (error) {
        if (result.status === "name-taken") {
          focusFirstError();
        } else if (result.status !== "stale") {
          setSubmitError(error);
        }

        return;
      }

      if (result.status === "updated") {
        toast.add({
          type: "success",
          title: "Ruleset updated",
        });
      }

      await returnToDetails();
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
        returnFocusRef={returnFocusRef}
      />

      <ConfirmDialog
        control={{
          open: pendingUpdate !== null,
          onOpenChange: (open) => {
            if (!open) setPendingUpdate(null);
          },
          finalFocus: returnFocusRef,
          confirmDisabled: stale,
        }}
        action="Apply ruleset changes"
        description="These changes affect the following published tournaments and will be visible to players in their change history."
        pendingLabel="Applying..."
        successMessage="Ruleset updated"
        onConfirm={confirmUpdate}
      >
        {pendingUpdate && (
          <>
            <ul className="divide-y rounded-lg border px-3">
              {pendingUpdate.tournaments.map((tournament) => (
                <li key={tournament.id} className="space-y-1 py-3">
                  <p className="break-words text-sm font-medium">
                    {tournament.name ?? "Unnamed tournament"}
                  </p>

                  <p className="text-sm text-muted-foreground">
                    {tournament.status === "postponed"
                      ? "Postponed"
                      : "Scheduled"}
                    {tournament.scheduledAt && (
                      <>
                        {" · "}
                        <time dateTime={tournament.scheduledAt.toISOString()}>
                          {formatLeagueDateTime(tournament.scheduledAt)}
                        </time>
                      </>
                    )}
                  </p>
                </li>
              ))}
            </ul>

            <div className="grid gap-2">
              <label
                htmlFor="ruleset-change-reason"
                className="text-sm font-medium"
              >
                Reason for change (optional)
              </label>

              <Input
                id="ruleset-change-reason"
                name="reason"
                maxLength={500}
                autoComplete="off"
                aria-describedby="ruleset-change-reason-description"
              />

              <p
                id="ruleset-change-reason-description"
                className="text-sm text-muted-foreground"
              >
                Players will be able to see this reason.
              </p>
            </div>
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}
