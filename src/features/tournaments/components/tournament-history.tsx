import { formatLeagueDateTime } from "#/lib/league-time";
import { tournamentHistoryLabels } from "../presentation";
import type { TournamentDetails } from "../service.server";

type TournamentHistoryProps = {
  history: TournamentDetails["history"];
};

export function TournamentHistory({ history }: TournamentHistoryProps) {
  if (history.length === 0) {
    return null;
  }

  return (
    <details className="space-y-4 border-t pt-4">
      <summary className="min-h-11 cursor-pointer rounded-md py-2 text-xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring">
        Change history ({history.length})
      </summary>

      {/* Entries are already ordered newest first by the history service. */}
      {/* biome-ignore lint/a11y/useSemanticElements: Required for Safari list accessibility. */}
      {/* biome-ignore lint/a11y/noRedundantRoles: Tailwind Preflight removes list markers. */}
      <ol role="list" className="divide-y rounded-lg border">
        {history.map((entry) => (
          <li key={entry.id} className="space-y-3 p-4">
            <div className="space-y-1">
              <h3 className="font-medium">
                {tournamentHistoryLabels[entry.action]}
              </h3>

              <p className="wrap-break-word text-sm text-muted-foreground">
                <time dateTime={entry.createdAt.toISOString()}>
                  {formatLeagueDateTime(entry.createdAt)}
                </time>
                {" · "}
                {entry.actorName}
              </p>
            </div>

            {entry.reason && (
              <p className="wrap-break-word whitespace-pre-line text-sm">
                {entry.reason}
              </p>
            )}

            {entry.changes.length > 0 && (
              <dl className="space-y-3">
                {entry.changes.map((change) => (
                  <div key={change.label} className="space-y-1 text-sm">
                    <dt className="wrap-break-word font-medium">
                      {change.label}
                    </dt>

                    <dd className="grid gap-2 sm:grid-cols-2 sm:gap-4">
                      <div>
                        <span className="text-muted-foreground">Previous</span>
                        <p className="wrap-break-word whitespace-pre-line">
                          {change.previous ?? "None"}
                        </p>
                      </div>

                      <div>
                        <span className="text-muted-foreground">New</span>
                        <p className="wrap-break-word whitespace-pre-line">
                          {change.current ?? "None"}
                        </p>
                      </div>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}
