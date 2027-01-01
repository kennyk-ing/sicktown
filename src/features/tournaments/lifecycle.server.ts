import { and, eq } from "drizzle-orm";
import { db } from "#/db/index.server";
import { type TournamentHistoryAction, tournaments } from "#/db/schema";
import { recordTournamentHistory } from "./history.server";
import { canDeleteTournament, getNextTournamentStatus } from "./lifecycle";
import {
  type DeleteTournamentInput,
  publicationRequirementsSchema,
  type TournamentAction,
  type TournamentActionInput,
} from "./schemas";
import { checkSchedule, readEligibleRuleset } from "./service.server";
import { createTournamentSnapshot } from "./snapshots";

// Require a corresponding history entry for every lifecycle action.
const historyActions = {
  publish: "published",
  postpone: "postponed",
  reschedule: "rescheduled",
  cancel: "cancelled",
} as const satisfies Record<TournamentAction, TournamentHistoryAction>;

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
    const requirements = publicationRequirementsSchema.safeParse({
      scheduledAt:
        input.action === "reschedule" ? input.scheduledAt : current.scheduledAt,
      rulesetId: current.rulesetId,
    });

    if (!requirements.success) {
      return { status: "incomplete" } as const;
    }

    const { scheduledAt, rulesetId } = requirements.data;

    if (
      action === "reschedule" &&
      scheduledAt.getTime() === current.scheduledAt?.getTime()
    ) {
      return { status: "schedule-unchanged" } as const;
    }

    const assignment = await readEligibleRuleset(tx, rulesetId);

    if (assignment.status !== "eligible") return assignment;

    if (!assignment.ruleset) {
      return { status: "incomplete" } as const;
    }

    if (input.action === "publish" || input.action === "reschedule") {
      const warning = await checkSchedule(tx, id, scheduledAt);
      const reviewed = input.confirmedSchedule;

      // A confirmation applies only to the time and warnings the admin saw.
      if (
        warning &&
        (!reviewed ||
          reviewed.scheduledAt.getTime() !== scheduledAt.getTime() ||
          reviewed.inPast !== warning.warnings.inPast ||
          reviewed.sameDay !== warning.warnings.sameDay)
      ) {
        return warning;
      }
    }

    const snapshot = createTournamentSnapshot(
      {
        name: current.name,
        description: current.description,
        scheduledAt,
      },
      assignment.ruleset,
    );

    // Include the original version in the update condition. If someone
    // changed the tournament while we were validating it, no row matches.
    const [updated] = await tx
      .update(tournaments)
      .set({
        status: nextStatus,
        scheduledAt,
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
      action: historyActions[action],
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
