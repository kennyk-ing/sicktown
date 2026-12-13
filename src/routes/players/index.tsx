import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRightIcon, PlusIcon, UsersIcon } from "lucide-react";
import { buttonVariants } from "#/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty";
import * as playersApi from "#/features/players/api";

export const Route = createFileRoute("/players/")({
  component: RouteComponent,
  loader: () => playersApi.listPlayers(),
  head: () => ({
    meta: [{ title: "Players | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const players = Route.useLoaderData();

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Players</h1>
          <p className="text-sm text-muted-foreground">
            {players.length} registered{" "}
            {players.length === 1 ? "player" : "players"}
          </p>
        </div>

        <Link
          to="/players/new"
          className={cn(
            buttonVariants({
              className: "min-h-11 px-4",
            }),
          )}
        >
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          Add player
        </Link>
      </header>

      {players.length > 0 ? (
        // biome-ignore lint/a11y/useSemanticElements: Required for Safari list accessibility.
        // biome-ignore lint/a11y/noRedundantRoles: Tailwind Preflight removes list markers.
        <ul role="list" className="divide-y overflow-hidden rounded-lg border">
          {players.map((player) => (
            <li key={player.id}>
              <Link
                to="/players/$playerId"
                params={{ playerId: player.id }}
                className="flex min-h-14 items-center gap-4 px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <span className="min-w-0 flex-1 wrap-break-word font-medium">
                  {player.firstName} {player.lastName}
                </span>

                <span className="shrink-0 text-sm text-muted-foreground">
                  {player.isActive ? "Active" : "Inactive"}
                </span>

                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No players yet</EmptyTitle>
            <EmptyDescription>
              Add your first player to get started.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}
