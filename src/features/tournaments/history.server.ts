import { asc, eq } from "drizzle-orm";
import { user } from "#/db/auth-schema";
import type { Transaction } from "#/db/index.server";
import { type TournamentHistoryAction, tournamentHistory } from "#/db/schema";
import { compareTournamentSnapshots } from "./history";
import { type TournamentSnapshot, tournamentSnapshotSchema } from "./snapshots";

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

export async function readTournamentHistory(
  tx: Transaction,
  tournamentId: string,
) {
  // Retrieve only the actor's display name. Account details aren't
  // needed for player-visible tournament history.
  const entries = await tx
    .select({
      id: tournamentHistory.id,
      action: tournamentHistory.action,
      actorName: user.name,
      createdAt: tournamentHistory.createdAt,
      reason: tournamentHistory.reason,
      snapshot: tournamentHistory.snapshot,
    })
    .from(tournamentHistory)
    .innerJoin(user, eq(tournamentHistory.actorId, user.id))
    .where(eq(tournamentHistory.tournamentId, tournamentId))
    .orderBy(asc(tournamentHistory.createdAt), asc(tournamentHistory.id));

  // Validate stored JSON before using it to compare configurations.
  const snapshots = entries.map((entry) =>
    tournamentSnapshotSchema.parse(entry.snapshot),
  );

  const history = entries.map((entry, index) => {
    // Initial publication establishes the baseline. Each subsequent
    // entry describes changes since the preceding public configuration.
    const changes =
      index === 0
        ? []
        : compareTournamentSnapshots(snapshots[index - 1], snapshots[index]);

    return {
      id: entry.id,
      action: entry.action,
      actorName: entry.actorName,
      createdAt: entry.createdAt,
      reason: entry.reason,
      changes,
    };
  });

  // Cancellation is final, so its snapshot is the last configuration
  // players saw before the tournament was cancelled.
  const cancellationSnapshot =
    entries.at(-1)?.action === "cancelled" ? (snapshots.at(-1) ?? null) : null;

  return {
    // Compare chronologically, then present the newest entries first.
    history: history.reverse(),
    cancellationSnapshot,
  };
}
