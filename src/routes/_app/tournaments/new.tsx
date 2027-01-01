import {
  createFileRoute,
  Link,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { useState } from "react";
import { hasPermission } from "#/auth/permissions";
import { buttonVariants } from "#/components/ui/button";
import { toast } from "#/components/ui/toast";
import * as tournamentsApi from "#/features/tournaments/api";
import { TournamentForm } from "#/features/tournaments/components/tournament-form";
import {
  tournamentFormOptions,
  tournamentFormSchema,
} from "#/features/tournaments/form-config";
import { useAppForm } from "#/hooks/form";

export const Route = createFileRoute("/_app/tournaments/new")({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.user.role, { tournament: ["manage"] })) {
      throw redirect({
        to: "/access-denied",
        replace: true,
      });
    }
  },
  loader: {
    staleReloadMode: "blocking",
    handler: () => tournamentsApi.listEligibleRulesets(),
  },
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Create tournament | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const router = useRouter();
  const rulesets = Route.useLoaderData();

  const [submitError, setSubmitError] = useState("");

  const form = useAppForm({
    ...tournamentFormOptions,
    onSubmitInvalid: () => {
      // Wait for validation messages to render and the fieldset to be enabled.
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(
            '#tournament-form [aria-invalid="true"]:not(:disabled)',
          )
          ?.focus();
      });
    },
    onSubmit: async ({ value }) => {
      setSubmitError("");

      // TanStack Form retains the original strings after validation.
      // Parsing converts them into the service's nullable fields and Date.
      const data = tournamentFormSchema.parse(value);

      let result: Awaited<ReturnType<typeof tournamentsApi.createTournament>>;

      try {
        result = await tournamentsApi.createTournament({ data });
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to create tournament. Please try again.");
        return;
      }

      if (result.status !== "created") {
        switch (result.status) {
          case "ruleset-not-found":
            setSubmitError(
              "The selected ruleset no longer exists. Select another ruleset or clear the selection.",
            );
            break;

          case "ruleset-retired":
            setSubmitError(
              "The selected ruleset has been retired. Select another ruleset or clear the selection.",
            );
            break;

          case "ruleset-ineligible":
            setSubmitError(
              "The selected ruleset can no longer be used for standalone tournaments. Select another ruleset or clear the selection.",
            );
            break;
        }

        // Refresh the available choices without discarding the draft.
        await router.invalidate();
        return;
      }

      toast.add({
        type: "success",
        title: "Tournament draft created",
      });

      await router.navigate({
        to: "/tournaments/$tournamentId",
        params: { tournamentId: result.id },
        replace: true,
      });

      await router.invalidate();
    },
  });

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <header className="space-y-4">
        <Link
          to="/tournaments"
          className={cn(
            buttonVariants({
              variant: "ghost",
              size: "sm",
            }),
          )}
        >
          <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
          Back to tournaments
        </Link>

        <h1 className="text-2xl font-semibold tracking-tight">
          Create tournament
        </h1>
      </header>

      <TournamentForm
        form={form}
        tournament={null}
        rulesets={rulesets}
        submitError={submitError}
        stale={false}
        returnFocusRef={null}
      />
    </div>
  );
}
