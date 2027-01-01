import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { CalendarDaysIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import { hasPermission } from "#/auth/permissions";
import { buttonVariants } from "#/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty";
import * as tournamentsApi from "#/features/tournaments/api";
import { getTournamentName } from "#/features/tournaments/presentation";
import { formatLeagueDateTime } from "#/lib/league-time";

export const Route = createFileRoute("/_app/tournaments/")({
  loader: () => tournamentsApi.listTournaments(),
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Tournaments | Sicktown Poker" }],
  }),
});

// Derive the list item type from the server function so it stays
// synchronized with the fields returned by the listing query.
type TournamentListItem = Awaited<
  ReturnType<typeof tournamentsApi.listTournaments>
>[number];

type TournamentListProps = {
  tournaments: TournamentListItem[];
};

function TournamentList({ tournaments }: TournamentListProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: Required for Safari list accessibility.
    // biome-ignore lint/a11y/noRedundantRoles: Tailwind Preflight removes list markers.
    <ul role="list" className="divide-y overflow-hidden rounded-lg border">
      {tournaments.map((tournament) => {
        const { name, scheduledAt, status, buyInAmount } = tournament;

        const previousSchedule =
          status === "postponed" || status === "cancelled";

        return (
          <li key={tournament.id}>
            <Link
              to="/tournaments/$tournamentId"
              params={{ tournamentId: tournament.id }}
              className="flex min-h-14 items-center gap-4 px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="wrap-break-word font-medium">
                  {name || !scheduledAt ? (
                    getTournamentName(tournament)
                  ) : (
                    <time dateTime={scheduledAt.toISOString()}>
                      {getTournamentName(tournament)}
                    </time>
                  )}
                </p>

                {name && scheduledAt && (
                  <p className="text-sm text-muted-foreground">
                    {previousSchedule && "Previously scheduled for "}
                    <time dateTime={scheduledAt.toISOString()}>
                      {formatLeagueDateTime(scheduledAt)}
                    </time>
                  </p>
                )}

                {!scheduledAt && (
                  <p className="text-sm text-muted-foreground">Date not set</p>
                )}
              </div>

              <span className="shrink-0 text-sm tabular-nums">
                {buyInAmount === null ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">Buy-in unavailable</span>
                  </>
                ) : (
                  <>
                    <span className="sr-only">Buy-in </span>${buyInAmount}
                  </>
                )}
              </span>

              <ChevronRightIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function RouteComponent() {
  const tournaments = Route.useLoaderData();
  const { user } = Route.useRouteContext();

  // The server returns tournaments in chronological order.
  // Filtering creates independent arrays that can safely be reversed.
  const scheduled = tournaments.filter(
    (tournament) => tournament.status === "scheduled",
  );

  const postponed = tournaments
    .filter((tournament) => tournament.status === "postponed")
    .reverse();

  const drafts = tournaments.filter(
    (tournament) => tournament.status === "draft",
  );

  const cancelled = tournaments
    .filter((tournament) => tournament.status === "cancelled")
    .reverse();

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Tournaments</h1>

        {hasPermission(user.role, { tournament: ["manage"] }) && (
          <Link
            to="/tournaments/new"
            className={cn(
              buttonVariants({
                className: "min-h-11 px-4",
              }),
            )}
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            Create tournament
          </Link>
        )}
      </header>

      {scheduled.length > 0 && (
        <section aria-labelledby="scheduled-heading" className="space-y-3">
          <h2
            id="scheduled-heading"
            className="text-xl font-semibold tracking-tight"
          >
            Scheduled
          </h2>

          <TournamentList tournaments={scheduled} />
        </section>
      )}

      {postponed.length > 0 && (
        <section aria-labelledby="postponed-heading" className="space-y-3">
          <h2
            id="postponed-heading"
            className="text-xl font-semibold tracking-tight"
          >
            Postponed
          </h2>

          <TournamentList tournaments={postponed} />
        </section>
      )}

      {drafts.length > 0 && (
        <section aria-labelledby="drafts-heading" className="space-y-3">
          <h2
            id="drafts-heading"
            className="text-xl font-semibold tracking-tight"
          >
            Drafts
          </h2>

          <TournamentList tournaments={drafts} />
        </section>
      )}

      {scheduled.length === 0 &&
        postponed.length === 0 &&
        drafts.length === 0 && (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarDaysIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No upcoming tournaments</EmptyTitle>
              <EmptyDescription>
                Check back when a tournament has been scheduled.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

      {cancelled.length > 0 && (
        <details className="space-y-3">
          <summary className="min-h-11 cursor-pointer rounded-md py-2 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            Cancelled tournaments ({cancelled.length})
          </summary>

          <TournamentList tournaments={cancelled} />
        </details>
      )}
    </div>
  );
}
