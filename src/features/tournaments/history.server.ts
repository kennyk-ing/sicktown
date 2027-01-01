import { and, eq } from "drizzle-orm";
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

// Cancelled tournaments retain the configuration players saw when
// they were cancelled, even if the assigned ruleset is later edited.
export async function findCancellationSnapshot(
  client: Pick<typeof db, "select">,
  tournamentId: string,
): Promise<TournamentSnapshot | null> {
  const [entry] = await client
    .select({ snapshot: tournamentHistory.snapshot })
    .from(tournamentHistory)
    .where(
      and(
        eq(tournamentHistory.tournamentId, tournamentId),
        eq(tournamentHistory.action, "cancelled"),
      ),
    )
    .limit(1);

  if (!entry) return null;

  // JSONB values must be validated before treating them as snapshots.
  return tournamentSnapshotSchema.parse(entry.snapshot);
}
