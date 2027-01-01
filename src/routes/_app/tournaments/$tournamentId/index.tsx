import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { hasPermission } from "#/auth/permissions";
import { buttonVariants } from "#/components/ui/button";
import * as tournamentsApi from "#/features/tournaments/api";
import { TournamentHistory } from "#/features/tournaments/components/tournament-history";
import { TournamentRules } from "#/features/tournaments/components/tournament-rules";
import { TournamentStatus } from "#/features/tournaments/components/tournament-status";
import { canEditTournament } from "#/features/tournaments/lifecycle";
import { getTournamentName } from "#/features/tournaments/presentation";
import { formatLeagueDateTime } from "#/lib/league-time";
import { idSchema } from "#/lib/validation";

export const Route = createFileRoute("/_app/tournaments/$tournamentId/")({
  loader: async ({ params }) => {
    const id = idSchema.safeParse(params.tournamentId);

    if (!id.success) {
      throw notFound();
    }

    const tournament = await tournamentsApi.findTournamentDetails({
      data: id.data,
    });

    // Missing tournaments and inaccessible drafts appear identical.
    if (!tournament) {
      throw notFound();
    }

    return tournament;
  },
  component: RouteComponent,
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `${getTournamentName(loaderData)} | Sicktown Poker`
          : "Tournament | Sicktown Poker",
      },
    ],
  }),
});

function RouteComponent() {
  const tournament = Route.useLoaderData();
  const { user } = Route.useRouteContext();

  const { name, description, status, scheduledAt, ruleset, history } =
    tournament;

  const previousSchedule = status === "postponed" || status === "cancelled";

  return (
    <div className="flex flex-col gap-8">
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

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="wrap-break-word text-2xl font-semibold tracking-tight">
              {name || !scheduledAt ? (
                getTournamentName(tournament)
              ) : (
                <time dateTime={scheduledAt.toISOString()}>
                  {getTournamentName(tournament)}
                </time>
              )}
            </h1>

            <TournamentStatus status={status} />
            {canEditTournament(status) &&
              hasPermission(user.role, { tournament: ["manage"] }) && (
                <Link
                  to="/tournaments/$tournamentId/edit"
                  params={{ tournamentId: tournament.id }}
                  className={cn(
                    buttonVariants({
                      variant: "outline",
                      className: "min-h-11 sm:ml-auto",
                    }),
                  )}
                >
                  Edit tournament
                </Link>
              )}
          </div>

          {name && scheduledAt && (
            <p className="text-muted-foreground">
              {previousSchedule && "Previously scheduled for "}
              <time dateTime={scheduledAt.toISOString()}>
                {formatLeagueDateTime(scheduledAt)}
              </time>
            </p>
          )}

          {!scheduledAt && (
            <p className="text-muted-foreground">Date not set</p>
          )}

          {description && (
            <p className="wrap-break-word whitespace-pre-line">{description}</p>
          )}
        </div>
      </header>

      {status === "draft" && (
        <p className="rounded-lg border bg-muted/50 p-4 text-sm">
          This draft is visible only to administrators.
        </p>
      )}

      {status === "postponed" && (
        <p className="rounded-lg border bg-muted/50 p-4 text-sm">
          This tournament has been postponed. A new date has not been set.
        </p>
      )}

      {status === "cancelled" && (
        <p className="rounded-lg border bg-muted/50 p-4 text-sm">
          This tournament has been cancelled. The details below reflect its
          configuration at the time of cancellation.
        </p>
      )}

      {ruleset ? (
        <TournamentRules ruleset={ruleset} />
      ) : (
        <section className="space-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Ruleset</h2>
          <p className="text-muted-foreground">No ruleset assigned.</p>
        </section>
      )}

      <TournamentHistory history={history} />
    </div>
  );
}
