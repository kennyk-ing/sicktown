import { and, eq } from "drizzle-orm";
import { db, type Transaction } from "#/db/index.server";
import { type TournamentHistoryAction, tournaments } from "#/db/schema";
import {
  findCancellationSnapshot,
  recordTournamentHistory,
  wasPreviouslyPublished,
} from "./history.server";
import { canDeleteTournament, getNextTournamentStatus } from "./lifecycle";
import {
  type DeleteTournamentInput,
  publicationRequirementsSchema,
  type TournamentAction,
  type TournamentActionInput,
} from "./schemas";
import { checkSchedule, readEligibleRuleset } from "./service.server";
import { createTournamentSnapshot } from "./snapshots";

// Publication is handled separately because its history action depends
// on whether players have previously seen the tournament.
const historyActions = {
  unpublish: "unpublished",
  postpone: "postponed",
  reschedule: "rescheduled",
  cancel: "cancelled",
  restore: "restored",
} as const satisfies Record<
  Exclude<TournamentAction, "publish">,
  TournamentHistoryAction
>;

async function getHistoryAction(
  tx: Transaction,
  tournamentId: string,
  action: TournamentAction,
): Promise<TournamentHistoryAction> {
  if (action === "publish") {
    return (await wasPreviouslyPublished(tx, tournamentId))
      ? "republished"
      : "published";
  }

  return historyActions[action];
}

export async function transitionTournament(
  input: TournamentActionInput,
  actorId: string,
) {
  const { id, version, action, reason } = input;

  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, id));

    if (!current) {
      return { status: "not-found" } as const;
    }

    if (current.version !== version) {
      return { status: "stale" } as const;
    }

    const nextStatus = getNextTournamentStatus(current.status, action);

    if (!nextStatus) {
      return { status: "invalid-status" } as const;
    }

    // Rescheduling replaces the previous date. Other actions preserve it.
    const scheduledAt =
      input.action === "reschedule" ? input.scheduledAt : current.scheduledAt;

    // A cancelled tournament may reference a ruleset that has since
    // been retired. Restoration can supply an active replacement.
    const rulesetId =
      input.action === "restore"
        ? (input.rulesetId ?? current.rulesetId)
        : current.rulesetId;

    const requirements = publicationRequirementsSchema.safeParse({
      scheduledAt,
      rulesetId,
    });

    if (!requirements.success) {
      return { status: "incomplete" } as const;
    }

    const schedule = requirements.data.scheduledAt;

    if (
      action === "reschedule" &&
      schedule.getTime() === current.scheduledAt?.getTime()
    ) {
      return { status: "schedule-unchanged" } as const;
    }

    const assignment = await readEligibleRuleset(
      tx,
      requirements.data.rulesetId,
    );

    if (assignment.status !== "eligible") return assignment;

    if (!assignment.ruleset) {
      return { status: "incomplete" } as const;
    }

    if (
      (input.action === "publish" || input.action === "reschedule") &&
      !input.confirmSchedule
    ) {
      const warning = await checkSchedule(tx, id, schedule);

      if (warning) return warning;
    }

    // Restoration returns the tournament to private preparation.
    // Keep the last public configuration in history until republication.
    const snapshot =
      action === "restore"
        ? await findCancellationSnapshot(tx, id)
        : createTournamentSnapshot(
            {
              name: current.name,
              description: current.description,
              scheduledAt: schedule,
            },
            assignment.ruleset,
          );

    if (!snapshot) {
      throw new Error("Cancelled tournament is missing its history snapshot");
    }

    const historyAction = await getHistoryAction(tx, id, action);

    // Include the original version in the update condition. If someone
    // changed the tournament while we were validating it, no row matches.
    const [updated] = await tx
      .update(tournaments)
      .set({
        status: nextStatus,
        scheduledAt: schedule,
        rulesetId: requirements.data.rulesetId,
        version: version + 1,
      })
      .where(and(eq(tournaments.id, id), eq(tournaments.version, version)))
      .returning({ version: tournaments.version });

    if (!updated) {
      return { status: "stale" } as const;
    }

    await recordTournamentHistory(tx, {
      tournamentId: id,
      actorId,
      action: historyAction,
      reason,
      snapshot,
    });

    return {
      status: "transitioned",
      id,
      tournamentStatus: nextStatus,
      version: updated.version,
    } as const;
  });
}

export async function deleteTournament({ id, version }: DeleteTournamentInput) {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({
        status: tournaments.status,
        version: tournaments.version,
      })
      .from(tournaments)
      .where(eq(tournaments.id, id))
      .for("update");

    if (!current) {
      return { status: "not-found" } as const;
    }

    if (current.version !== version) {
      return { status: "stale" } as const;
    }

    if (!canDeleteTournament(current.status)) {
      return { status: "invalid-status" } as const;
    }

    // The foreign key automatically removes this tournament's history.
    // Its assigned ruleset remains available for other tournaments.
    await tx.delete(tournaments).where(eq(tournaments.id, id));

    return { status: "deleted" } as const;
  });
}
