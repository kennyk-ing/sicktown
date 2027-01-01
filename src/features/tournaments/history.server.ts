import { and, desc, eq } from "drizzle-orm";
import type { db, Transaction } from "#/db/index.server";
import { type TournamentHistoryAction, tournamentHistory } from "#/db/schema";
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

export async function wasPreviouslyPublished(
  tx: Transaction,
  tournamentId: string,
) {
  // Private drafts never generate history. Any existing entry means
  // the tournament has already been published at least once.
  const [entry] = await tx
    .select({ id: tournamentHistory.id })
    .from(tournamentHistory)
    .where(eq(tournamentHistory.tournamentId, tournamentId))
    .limit(1);

  return entry !== undefined;
}

// Both the database client and transaction client support select queries.
// This allows the same reader to be used for display and restoration.
export async function findCancellationSnapshot(
  client: Pick<typeof db, "select">,
  tournamentId: string,
): Promise<TournamentSnapshot | null> {
  // A tournament may have been restored and cancelled multiple times.
  // Use the most recent cancellation.
  const [entry] = await client
    .select({ snapshot: tournamentHistory.snapshot })
    .from(tournamentHistory)
    .where(
      and(
        eq(tournamentHistory.tournamentId, tournamentId),
        eq(tournamentHistory.action, "cancelled"),
      ),
    )
    .orderBy(desc(tournamentHistory.createdAt), desc(tournamentHistory.id))
    .limit(1);

  if (!entry) return null;

  // JSONB values must be validated before treating them as snapshots.
  return tournamentSnapshotSchema.parse(entry.snapshot);
}
