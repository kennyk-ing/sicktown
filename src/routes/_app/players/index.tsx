import {
  createFileRoute,
  Link,
  stripSearchParams,
  useHydrated,
} from "@tanstack/react-router";
import { cn } from "cn";
import {
  ChevronRightIcon,
  PlusIcon,
  SearchIcon,
  UsersIcon,
} from "lucide-react";
import { useState, useTransition } from "react";
import { z } from "zod";
import { hasPermission } from "#/auth/permissions";
import { Button, buttonVariants } from "#/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty";
import { Input } from "#/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "#/components/ui/native-select";
import * as playersApi from "#/features/players/api";

const defaultSearch = {
  q: "",
  status: "all",
} as const;

const rosterSearchSchema = z.object({
  q: z.string().catch(defaultSearch.q).default(defaultSearch.q),
  status: z
    .enum(["all", "active", "inactive"])
    .catch(defaultSearch.status)
    .default(defaultSearch.status),
});

export const Route = createFileRoute("/_app/players/")({
  validateSearch: rosterSearchSchema,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  component: RouteComponent,
  loader: () => playersApi.listPlayers(),
  head: () => ({
    meta: [{ title: "Players | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const hydrated = useHydrated();
  const { user } = Route.useRouteContext();
  const players = Route.useLoaderData();
  const { q, status } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [searchText, setSearchText] = useState(q);
  const [isSearching, startSearch] = useTransition();

  const query = q.trim().toLowerCase();

  const filteredPlayers = players.filter((player) => {
    const matchesName = `${player.firstName} ${player.lastName}`
      .toLowerCase()
      .includes(query);

    const matchesStatus =
      status === "all" ||
      (status === "active" && player.isActive) ||
      (status === "inactive" && !player.isActive);

    return matchesName && matchesStatus;
  });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Players</h1>
          <p className="text-sm text-muted-foreground">
            Showing {filteredPlayers.length} of {players.length} players
          </p>
        </div>

        {hasPermission(user.role, { player: ["create"] }) && (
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
        )}
      </header>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          disabled={!hydrated}
          type="search"
          className="h-11"
          aria-label="Search players"
          placeholder="Search players..."
          value={isSearching ? searchText : q}
          onChange={(e) => {
            const value = e.currentTarget.value;

            // Keep typing responsive while the router updates the URL.
            setSearchText(value);

            startSearch(async () => {
              await navigate({
                search: (prev) => ({
                  ...prev,
                  q: value,
                }),
                replace: true,
                resetScroll: false,
              });
            });
          }}
        />

        <NativeSelect
          disabled={!hydrated}
          aria-label="Membership status"
          className="w-full sm:w-40 [&>select]:h-11"
          value={status}
          onChange={(e) => {
            void navigate({
              search: (prev) => ({
                ...prev,
                status: rosterSearchSchema.shape.status.parse(e.target.value),
              }),
              replace: true,
              resetScroll: false,
            });
          }}
        >
          <NativeSelectOption value="all">All players</NativeSelectOption>
          <NativeSelectOption value="active">Active</NativeSelectOption>
          <NativeSelectOption value="inactive">Inactive</NativeSelectOption>
        </NativeSelect>
      </div>

      {filteredPlayers.length > 0 ? (
        // biome-ignore lint/a11y/useSemanticElements: Required for Safari list accessibility.
        // biome-ignore lint/a11y/noRedundantRoles: Tailwind Preflight removes list markers.
        <ul role="list" className="divide-y overflow-hidden rounded-lg border">
          {filteredPlayers.map((player) => (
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
              {players.length === 0 ? (
                <UsersIcon aria-hidden="true" />
              ) : (
                <SearchIcon aria-hidden="true" />
              )}
            </EmptyMedia>
            <EmptyTitle>
              {players.length === 0 ? "No players yet" : "No matching players"}
            </EmptyTitle>
            <EmptyDescription>
              {players.length === 0
                ? "Add your first player to get started."
                : "Try adjusting your search or filters."}
            </EmptyDescription>
          </EmptyHeader>

          {players.length > 0 && (
            <Button
              disabled={!hydrated}
              variant="outline"
              className="min-h-11"
              onClick={() => {
                void navigate({
                  search: defaultSearch,
                  replace: true,
                  resetScroll: false,
                });
              }}
            >
              Clear filters
            </Button>
          )}
        </Empty>
      )}
    </div>
  );
}
