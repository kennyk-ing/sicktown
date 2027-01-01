import type { TournamentHistoryAction, TournamentStatus } from "#/db/schema";
import { formatLeagueDateTime } from "#/lib/league-time";

// Require a display label whenever a new tournament status is introduced.
export const tournamentStatusLabels = {
  draft: "Draft",
  scheduled: "Scheduled",
  postponed: "Postponed",
  cancelled: "Cancelled",
} satisfies Record<TournamentStatus, string>;

export const tournamentHistoryLabels = {
  published: "Tournament published",
  updated: "Tournament updated",
  rulesetUpdated: "Ruleset updated",
  postponed: "Tournament postponed",
  rescheduled: "Tournament rescheduled",
  cancelled: "Tournament cancelled",
} satisfies Record<TournamentHistoryAction, string>;

type TournamentIdentity = {
  name: string | null;
  scheduledAt: Date | null;
};

export function getTournamentName(tournament: TournamentIdentity): string {
  if (tournament.name) {
    return tournament.name;
  }

  // Standalone tournaments don't require a name or tournament number.
  if (tournament.scheduledAt) {
    return formatLeagueDateTime(tournament.scheduledAt);
  }

  return "Unnamed tournament";
}
