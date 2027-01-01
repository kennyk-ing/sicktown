import type { Transaction } from "#/db/index.server";
import { type TournamentHistoryAction, tournamentHistory } from "#/db/schema";
import type { TournamentSnapshot } from "./snapshots";

type TournamentHistoryInput = {
  tournamentId: string;
  actorId: string;
  action: TournamentHistoryAction;
  snapshot: TournamentSnapshot;
  reason: string | null;
};

// Require an existing transaction so a tournament change and its
// history entry always succeed or fail together.
export async function recordTournamentHistory(
  tx: Transaction,
  entry: TournamentHistoryInput,
) {
  await tx.insert(tournamentHistory).values(entry);
}
