import {
  createFileRoute,
  Link,
  notFound,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { useRef, useState } from "react";
import { hasPermission } from "#/auth/permissions";
import { ConfirmDialog } from "#/components/confirm-dialog";
import { buttonVariants } from "#/components/ui/button";
import { Textarea } from "#/components/ui/textarea";
import { toast } from "#/components/ui/toast";
import type { Tournament } from "#/db/schema";
import * as tournamentsApi from "#/features/tournaments/api";
import { TournamentForm } from "#/features/tournaments/components/tournament-form";
import { TournamentChanges } from "#/features/tournaments/components/tournament-history";
import {
  createTournamentFormSchema,
  toTournamentFormValues,
  tournamentFormOptions,
} from "#/features/tournaments/form-config";
import { canEditTournament } from "#/features/tournaments/lifecycle";
import { getTournamentName } from "#/features/tournaments/presentation";
import type { UpdateTournamentInput } from "#/features/tournaments/schemas";
import { useAppForm } from "#/hooks/form";
import { idSchema } from "#/lib/validation";

export const Route = createFileRoute("/_app/tournaments/$tournamentId/edit")({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.user.role, { tournament: ["manage"] })) {
      throw redirect({
        to: "/access-denied",
        replace: true,
      });
    }
  },
  loader: {
    // Initialize the editor with the latest saved tournament.
    staleReloadMode: "blocking",
    handler: async ({ params }) => {
      const id = idSchema.safeParse(params.tournamentId);

      if (!id.success) {
        throw notFound();
      }

      const tournament = await tournamentsApi.findTournamentById({
        data: id.data,
      });

      if (!tournament) {
        throw notFound();
      }

      if (!canEditTournament(tournament.status)) {
        throw redirect({
          to: "/tournaments/$tournamentId",
          params: { tournamentId: tournament.id },
          replace: true,
        });
      }

      const rulesets = await tournamentsApi.listEligibleRulesets();

      return { tournament, rulesets };
    },
  },
  component: RouteComponent,
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `Edit ${getTournamentName(loaderData.tournament)} | Sicktown Poker`
          : "Edit tournament | Sicktown Poker",
      },
    ],
  }),
});

function RouteComponent() {
  const { tournament, rulesets } = Route.useLoaderData();

  return (
    <TournamentEditor
      key={tournament.id}
      tournament={tournament}
      rulesets={rulesets}
    />
  );
}

type TournamentEditorProps = {
  tournament: Tournament;
  rulesets: Awaited<ReturnType<typeof tournamentsApi.listEligibleRulesets>>;
};

// Derive the confirmation data from the server function so the editor
// stays synchronized with the service's response.
type UpdateResult = Awaited<ReturnType<typeof tournamentsApi.updateTournament>>;

type TournamentReview = Extract<
  UpdateResult,
  { status: "confirmation-required" }
>;

type PendingUpdate = {
  data: UpdateTournamentInput;
  review: TournamentReview;
};

function TournamentEditor({ tournament, rulesets }: TournamentEditorProps) {
  const router = useRouter();
  const returnFocusRef = useRef<HTMLButtonElement>(null);

  // Preserve the original version and form values across loader refreshes.
  // An administrator's unsaved work must never be silently replaced.
  const [original] = useState(() => ({
    tournament,
    values: toTournamentFormValues(tournament),
    schema: createTournamentFormSchema(
      tournament.scheduledAt,
      tournament.status !== "draft",
    ),
  }));

  const [submitError, setSubmitError] = useState("");
  const [stale, setStale] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<PendingUpdate | null>(
    null,
  );

  async function returnToDetails() {
    await router.invalidate();

    await router.navigate({
      to: "/tournaments/$tournamentId",
      params: { tournamentId: original.tournament.id },
      replace: true,
    });
  }

  // Initial submissions and confirmed retries can encounter the same
  // conflicts and configuration errors.
  function getUpdateError(result: UpdateResult) {
    switch (result.status) {
      case "stale":
        setStale(true);
        return "This tournament has changed since you opened it.";

      case "not-found":
        return "This tournament no longer exists.";

      case "invalid-status":
        return "This tournament can no longer be edited.";

      case "incomplete":
        return "A published tournament requires a schedule and ruleset.";

      case "reschedule-required":
        return "Use the Reschedule action to change this tournament's date.";

      case "ruleset-not-found":
        return "The selected ruleset no longer exists.";

      case "ruleset-retired":
        return "The selected ruleset has been retired.";

      case "ruleset-ineligible":
        return "The selected ruleset is no longer eligible for standalone tournaments.";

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

    const result = await tournamentsApi.updateTournament({
      data: {
        ...pendingUpdate.data,
        confirmation: pendingUpdate.review.confirmation,
        reason: typeof reason === "string" ? reason : null,
      },
    });

    if (result.status === "confirmation-required") {
      // Refresh the review without closing the dialog or losing the reason.
      setPendingUpdate({
        data: pendingUpdate.data,
        review: result,
      });

      return {
        success: false,
        error:
          "The ruleset or scheduling warnings have changed. Review the updated information before applying.",
      } as const;
    }

    const error = getUpdateError(result);

    if (error) {
      return { success: false, error } as const;
    }

    if (result.status !== "updated" && result.status !== "unchanged") {
      return {
        success: false,
        error: "Unable to apply tournament changes. Please try again.",
      } as const;
    }

    await returnToDetails();

    // ConfirmDialog provides its own success notification.
    return { success: true } as const;
  }

  const form = useAppForm({
    ...tournamentFormOptions,
    defaultValues: original.values,
    validators: {
      onDynamic: original.schema,
    },
    onSubmitInvalid: () => {
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(
            '#tournament-form [aria-invalid="true"]:not(:disabled)',
          )
          ?.focus();
      });
    },
    onSubmit: async ({ value }) => {
      if (stale) return;

      setSubmitError("");

      const data: UpdateTournamentInput = {
        ...original.schema.parse(value),
        id: original.tournament.id,
        version: original.tournament.version,
        reason: null,
      };

      let result: UpdateResult;

      try {
        result = await tournamentsApi.updateTournament({ data });
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to update tournament. Please try again.");
        return;
      }

      if (result.status === "confirmation-required") {
        // Retain the exact submission the administrator is reviewing.
        setPendingUpdate({
          data,
          review: result,
        });

        return;
      }

      const error = getUpdateError(result);

      if (error) {
        if (result.status !== "stale") {
          setSubmitError(error);
        }

        if (
          result.status === "ruleset-not-found" ||
          result.status === "ruleset-retired" ||
          result.status === "ruleset-ineligible"
        ) {
          await router.invalidate();
        }

        return;
      }

      if (result.status === "updated") {
        toast.add({
          type: "success",
          title: "Tournament updated",
        });
      }

      await returnToDetails();
    },
  });

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <header className="space-y-4">
        <Link
          to="/tournaments/$tournamentId"
          params={{ tournamentId: original.tournament.id }}
          className={cn(
            buttonVariants({
              variant: "ghost",
              size: "sm",
            }),
          )}
        >
          <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
          Back to tournament
        </Link>

        <h1 className="text-2xl font-semibold tracking-tight">
          Edit tournament
        </h1>
      </header>

      <TournamentForm
        form={form}
        tournament={original.tournament}
        rulesets={rulesets}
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
        action="Apply tournament changes"
        description="These changes will be visible to players in the tournament's change history."
        pendingLabel="Applying..."
        successMessage="Tournament updated"
        onConfirm={confirmUpdate}
      >
        {pendingUpdate && (
          <>
            {pendingUpdate.review.warnings.inPast && (
              <p className="rounded-lg border border-destructive p-3 text-sm">
                The proposed start time is in the past.
              </p>
            )}

            {pendingUpdate.review.warnings.sameDay && (
              <p className="rounded-lg border border-destructive p-3 text-sm">
                Another tournament is scheduled on the same day.
              </p>
            )}

            <TournamentChanges changes={pendingUpdate.review.changes} />

            <div className="grid gap-2">
              <label
                htmlFor="tournament-change-reason"
                className="text-sm font-medium"
              >
                Reason for change (optional)
              </label>

              <Textarea
                id="tournament-change-reason"
                name="reason"
                rows={3}
                maxLength={500}
                aria-describedby="tournament-change-reason-description"
              />

              <p
                id="tournament-change-reason-description"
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
