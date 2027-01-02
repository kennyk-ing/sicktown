import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import { hasPermission } from "#/auth/permissions";
import { canRevokeSessions } from "#/auth/policies";
import { roleDetails } from "#/auth/roles";
import { buttonVariants } from "#/components/ui/button";
import { AccountRoleControl } from "#/features/players/account-role-control";
import * as playersApi from "#/features/players/api";
import { PlayerBanControl } from "#/features/players/player-ban-control";
import { SessionRevocationControl } from "#/features/players/session-revocation-control";
import { formatLeagueDateTime } from "#/lib/league-time";
import { idSchema } from "#/lib/validation";

export const Route = createFileRoute("/_app/players/$playerId/")({
  loader: async ({ params, context }) => {
    const parsedId = idSchema.safeParse(params.playerId);

    if (!parsedId.success) {
      throw notFound();
    }

    const player = await playersApi.findPlayerById({
      data: parsedId.data,
    });

    if (!player) {
      throw notFound();
    }

    const [account, banDetails] = await Promise.all([
      hasPermission(context.user.role, { account: ["view"] })
        ? playersApi.findPlayerAccount({ data: player.id })
        : null,
      hasPermission(context.user.role, { player: ["ban"] })
        ? playersApi.findPlayerBanDetails({ data: player.id })
        : null,
    ]);

    return { player, account, banDetails };
  },
  component: RouteComponent,
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `${loaderData.player.firstName} ${loaderData.player.lastName} | Sicktown Poker`
          : "Player | Sicktown Poker",
      },
    ],
  }),
});

function RouteComponent() {
  const { user } = Route.useRouteContext();
  const { player, account, banDetails } = Route.useLoaderData();

  const canChangeRole =
    account !== null && hasPermission(user.role, { user: ["set-role"] });

  const canManageSessions =
    account !== null &&
    !account.banned &&
    !banDetails?.bannedAt &&
    canRevokeSessions(user, account.id);

  return (
    <div className="flex flex-col gap-6">
      <header className="space-y-4">
        <Link
          to="/players"
          className={cn(
            buttonVariants({
              variant: "ghost",
              className: "-ml-3 min-h-11 text-muted-foreground",
            }),
          )}
        >
          <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
          Back to players
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">
            {player.firstName} {player.lastName}
          </h1>

          {hasPermission(user.role, { player: ["update"] }) && (
            <Link
              to="/players/$playerId/edit"
              params={{ playerId: player.id }}
              className={cn(
                buttonVariants({
                  variant: "outline",
                  className: "min-h-11 px-4",
                }),
              )}
            >
              Edit player
            </Link>
          )}
        </div>
      </header>

      <section className="space-y-4 rounded-lg border p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Player information</h2>

        <dl>
          <div className="space-y-1">
            <dt className="text-sm text-muted-foreground">Membership status</dt>
            <dd className="font-medium">
              {player.isActive ? "Active" : "Inactive"}
            </dd>
          </div>
        </dl>
      </section>

      {banDetails && (
        <section
          key={player.id}
          className="space-y-3 rounded-lg border p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">League eligibility</h2>
            {account?.id !== user.id && (
              <PlayerBanControl
                playerId={player.id}
                name={`${player.firstName} ${player.lastName}`}
                banned={banDetails.bannedAt !== null}
              />
            )}
          </div>

          {banDetails.bannedAt ? (
            <p className="font-medium text-destructive">
              Banned since {formatLeagueDateTime(banDetails.bannedAt)}
            </p>
          ) : (
            <p>No current ban</p>
          )}

          {banDetails.history.length > 0 && (
            <details className="border-t pt-2">
              <summary className="min-h-11 cursor-pointer rounded-md py-3 font-medium focus-visible:outline-2 focus-visible:outline-ring">
                Ban history ({banDetails.history.length})
              </summary>
              <ol className="divide-y">
                {banDetails.history.map((entry) => (
                  <li key={entry.id} className="space-y-1 py-3">
                    <p className="font-medium">
                      {entry.action === "playerBanned"
                        ? "Banned"
                        : "Reinstated"}{" "}
                      by {entry.actorName}
                    </p>
                    <time
                      className="block text-sm text-muted-foreground"
                      dateTime={entry.createdAt.toISOString()}
                    >
                      {formatLeagueDateTime(entry.createdAt)}
                    </time>
                    <p className="whitespace-pre-wrap wrap-break-word">
                      {entry.reason}
                    </p>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>
      )}

      {hasPermission(user.role, { account: ["view"] }) && (
        <section className="space-y-4 rounded-lg border p-4 sm:p-6">
          <h2 className="text-lg font-semibold">User account</h2>

          {account ? (
            <>
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1">
                  <dt className="text-sm text-muted-foreground">
                    Email address
                  </dt>
                  <dd className="wrap-break-word font-medium">
                    {account.email}
                  </dd>
                </div>

                <div className="space-y-1">
                  <dt className="text-sm text-muted-foreground">
                    Account status
                  </dt>
                  <dd className="font-medium">
                    {banDetails?.bannedAt
                      ? "Sign-in blocked"
                      : account.banned
                        ? "Suspended"
                        : "Enabled"}
                  </dd>
                </div>
                <div className="space-y-1">
                  <dt className="text-sm text-muted-foreground">Role</dt>
                  <dd className="font-medium">
                    {roleDetails[account.role].label}
                  </dd>
                </div>
              </dl>
              {(canChangeRole || canManageSessions) && (
                <div
                  key={account.id}
                  className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:flex-wrap sm:justify-end"
                >
                  {canChangeRole && (
                    <AccountRoleControl
                      playerId={player.id}
                      currentRole={account.role}
                      isSelf={user.id === account.id}
                    />
                  )}

                  {canManageSessions && (
                    <SessionRevocationControl playerId={player.id} />
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              This player does not have a user account.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
