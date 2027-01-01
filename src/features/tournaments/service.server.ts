import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, ne } from "drizzle-orm";
import { hasPermission } from "#/auth/permissions";
import type { Role } from "#/auth/roles";
import { db, type Transaction } from "#/db/index.server";
import { rulesets, tournamentHistory, tournaments } from "#/db/schema";
import {
  listActiveRulesets,
  readRuleset,
} from "#/features/rulesets/service.server";
import { compareTournamentSnapshots } from "./history";
import {
  readTournamentHistory,
  recordTournamentHistory,
} from "./history.server";
import { canEditTournament, isStandaloneRulesetEligible } from "./lifecycle";
import { getSchedulingWarnings } from "./scheduling";
import {
  type CreateTournamentInput,
  publicationRequirementsSchema,
  type UpdateTournamentInput,
} from "./schemas";
import {
  createTournamentSnapshot,
  toStandaloneRuleset,
  tournamentSnapshotSchema,
} from "./snapshots";

function visibilityFilter(role: Role) {
  // Drizzle omits undefined conditions, allowing administrators
  // to retrieve tournaments regardless of publication status.
  if (hasPermission(role, { tournament: ["manage"] })) {
    return undefined;
  }

  return ne(tournaments.status, "draft");
}

export async function listTournaments(role: Role) {
  const rows = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      status: tournaments.status,
      scheduledAt: tournaments.scheduledAt,
      buyInAmount: rulesets.buyInAmount,
      cancellationSnapshot: tournamentHistory.snapshot,
    })
    .from(tournaments)
    // Incomplete drafts may not have an assigned ruleset.
    .leftJoin(rulesets, eq(tournaments.rulesetId, rulesets.id))
    // Cancellation is final, so there is only one cancellation entry
    // for each tournament that has been cancelled.
    .leftJoin(
      tournamentHistory,
      and(
        eq(tournamentHistory.tournamentId, tournaments.id),
        eq(tournamentHistory.action, "cancelled"),
      ),
    )
    .where(visibilityFilter(role))
    .orderBy(asc(tournaments.scheduledAt), asc(tournaments.id));

  return rows.map(({ cancellationSnapshot, ...tournament }) => {
    if (tournament.status !== "cancelled") {
      return tournament;
    }

    // Subsequent ruleset edits must not change a cancelled tournament's
    // advertised buy-in. Never fall back to the current configuration.
    const snapshot = tournamentSnapshotSchema.safeParse(cancellationSnapshot);

    return {
      ...tournament,
      buyInAmount: snapshot.success ? snapshot.data.ruleset.buyIn.amount : null,
    };
  });
}

export const findTournamentById = (tournamentId: string, role: Role) =>
  readTournament(db, tournamentId, role);

// Accept either the database client or a transaction so every tournament
// lookup applies the same visibility restrictions.
async function readTournament(
  client: Pick<typeof db, "select">,
  tournamentId: string,
  role: Role,
) {
  const [tournament] = await client
    .select()
    .from(tournaments)
    .where(and(eq(tournaments.id, tournamentId), visibilityFilter(role)));

  return tournament ?? null;
}

export async function findTournamentDetails(tournamentId: string, role: Role) {
  return db.transaction(
    async (tx) => {
      // Check visibility before retrieving configuration or history.
      // An inaccessible draft behaves like a nonexistent tournament.
      const tournament = await readTournament(tx, tournamentId, role);

      if (!tournament) return null;

      const { history, cancellationSnapshot } = await readTournamentHistory(
        tx,
        tournamentId,
      );

      const { id, name, description, status, scheduledAt, version } =
        tournament;

      if (status === "cancelled") {
        // Never substitute the current ruleset for a cancelled
        // tournament's historical configuration.
        if (!cancellationSnapshot) {
          throw new Error(
            "Cancelled tournament is missing its cancellation snapshot",
          );
        }

        return {
          id,
          name: cancellationSnapshot.name,
          description: cancellationSnapshot.description,
          status,
          scheduledAt: new Date(cancellationSnapshot.scheduledAt),
          version,
          ruleset: cancellationSnapshot.ruleset,
          history,
        };
      }

      const ruleset = tournament.rulesetId
        ? await readRuleset(tx, tournament.rulesetId)
        : null;

      // Only drafts may exist without a complete configuration.
      if (status !== "draft" && !ruleset) {
        throw new Error("Published tournament is missing its ruleset");
      }

      return {
        id,
        name,
        description,
        status,
        scheduledAt,
        version,
        ruleset: ruleset ? toStandaloneRuleset(ruleset) : null,
        history,
      };
    },
    {
      // Read the tournament, configuration and history from the same
      // database snapshot, even if an edit occurs between queries.
      isolationLevel: "repeatable read",
      accessMode: "read only",
    },
  );
}

// Exclude null from the detail type because the route will handle
// missing and inaccessible tournaments before rendering the page.
export type TournamentDetails = NonNullable<
  Awaited<ReturnType<typeof findTournamentDetails>>
>;

export async function readEligibleRuleset(
  tx: Transaction,
  rulesetId: string | null,
) {
  // Drafts may be saved before a ruleset has been selected.
  if (rulesetId === null) {
    return { status: "eligible", ruleset: null } as const;
  }

  // Ruleset edits acquire the same parent row lock. This keeps
  // the configuration consistent while we validate and use it.
  const [current] = await tx
    .select({
      retiredAt: rulesets.retiredAt,
    })
    .from(rulesets)
    .where(eq(rulesets.id, rulesetId))
    .for("update");

  if (!current) {
    return { status: "ruleset-not-found" } as const;
  }

  if (current.retiredAt) {
    return { status: "ruleset-retired" } as const;
  }

  const ruleset = await readRuleset(tx, rulesetId);

  if (!ruleset) {
    return { status: "ruleset-not-found" } as const;
  }

  if (!isStandaloneRulesetEligible(ruleset)) {
    return { status: "ruleset-ineligible" } as const;
  }

  return { status: "eligible", ruleset } as const;
}

export async function checkSchedule(
  tx: Transaction,
  tournamentId: string,
  scheduledAt: Date,
) {
  // Exclude the tournament being edited so it cannot conflict
  // with its own previously scheduled date.
  const scheduled = await tx
    .select({ scheduledAt: tournaments.scheduledAt })
    .from(tournaments)
    .where(
      and(
        eq(tournaments.status, "scheduled"),
        ne(tournaments.id, tournamentId),
      ),
    );

  // The database requires scheduled tournaments to have a date,
  // but the column's TypeScript type also accommodates drafts.
  const dates = scheduled
    .map((tournament) => tournament.scheduledAt)
    .filter((date) => date !== null);

  const warnings = getSchedulingWarnings(scheduledAt, dates, new Date());

  if (!warnings.inPast && !warnings.sameDay) return null;

  return {
    status: "confirmation-required",
    warnings,
  } as const;
}

export const createTournament = async (input: CreateTournamentInput) =>
  db.transaction(async (tx) => {
    const assignment = await readEligibleRuleset(tx, input.rulesetId);

    if (assignment.status !== "eligible") return assignment;

    const [created] = await tx
      .insert(tournaments)
      .values({
        name: input.name,
        description: input.description,
        scheduledAt: input.scheduledAt,
        rulesetId: input.rulesetId,
      })
      .returning({ id: tournaments.id });

    return { status: "created", id: created.id } as const;
  });

export const updateTournament = async (
  input: UpdateTournamentInput,
  actorId: string,
) => {
  const {
    id,
    version,
    name,
    description,
    scheduledAt,
    rulesetId,
    reason,
    confirmation,
  } = input;

  return db.transaction(async (tx) => {
    // Always lock the ruleset before the tournament. Shared ruleset
    // edits will acquire these locks in the same order.
    const assignment = await readEligibleRuleset(tx, rulesetId);

    if (assignment.status !== "eligible") return assignment;

    const [current] = await tx
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, id))
      .for("update");

    if (!current) {
      return { status: "not-found" } as const;
    }

    if (current.version !== version) {
      return { status: "stale" } as const;
    }

    if (!canEditTournament(current.status)) {
      return { status: "invalid-status" } as const;
    }

    const stored = {
      name: current.name,
      description: current.description,
      scheduledAt: current.scheduledAt,
      rulesetId: current.rulesetId,
    };

    const proposed = {
      name,
      description,
      scheduledAt,
      rulesetId,
    };

    // Avoid unnecessary confirmations, version changes and history entries.
    if (isDeepStrictEqual(stored, proposed)) {
      return { status: "unchanged", id, version } as const;
    }

    if (current.status !== "draft") {
      const requirements = publicationRequirementsSchema.safeParse(proposed);

      if (!requirements.success || !assignment.ruleset) {
        return { status: "incomplete" } as const;
      }

      const scheduleChanged =
        current.scheduledAt?.getTime() !==
        requirements.data.scheduledAt.getTime();

      // Postponed tournaments retain their original schedule until
      // an administrator explicitly reschedules them.
      if (current.status === "postponed" && scheduleChanged) {
        return { status: "reschedule-required" } as const;
      }

      // Editing unrelated fields should not repeat scheduling warnings.
      const warning = scheduleChanged
        ? await checkSchedule(tx, id, requirements.data.scheduledAt)
        : null;

      const warnings = warning?.warnings ?? {
        inPast: false,
        sameDay: false,
      };

      const snapshot = createTournamentSnapshot(
        {
          name,
          description,
          scheduledAt: requirements.data.scheduledAt,
        },
        assignment.ruleset,
      );

      const review = {
        rulesetId: requirements.data.rulesetId,
        rulesetVersion: assignment.ruleset.version,
        inPast: warnings.inPast,
        sameDay: warnings.sameDay,
      };

      // A newly selected ruleset may change while the confirmation
      // dialog is open. New scheduling conflicts also require review.
      if (!confirmation || !isDeepStrictEqual(confirmation, review)) {
        if (!current.scheduledAt || !current.rulesetId) {
          throw new Error("Published tournament is missing its configuration");
        }

        // Reuse the proposed ruleset when the assignment hasn't changed.
        // A replacement requires the previous ruleset for comparison.
        const previousRuleset =
          current.rulesetId === rulesetId
            ? assignment.ruleset
            : await readRuleset(tx, current.rulesetId);

        if (!previousRuleset) {
          throw new Error("Published tournament is missing its ruleset");
        }

        const previousSnapshot = createTournamentSnapshot(
          {
            name: current.name,
            description: current.description,
            scheduledAt: current.scheduledAt,
          },
          previousRuleset,
        );

        return {
          status: "confirmation-required",
          changes: compareTournamentSnapshots(previousSnapshot, snapshot),
          warnings,
          confirmation: review,
        } as const;
      }

      await recordTournamentHistory(tx, {
        tournamentId: id,
        actorId,
        action: "updated",
        reason,
        snapshot,
      });
    }

    const [updated] = await tx
      .update(tournaments)
      .set({
        ...proposed,
        version: version + 1,
      })
      .where(eq(tournaments.id, id))
      .returning({ version: tournaments.version });

    return { status: "updated", id, version: updated.version } as const;
  });
};

export async function listEligibleRulesets() {
  const activeRulesets = await listActiveRulesets();

  // Use the same eligibility rules enforced when saving a tournament.
  // Locked rulesets remain available for assignment.
  return activeRulesets.filter(isStandaloneRulesetEligible).map((ruleset) => ({
    id: ruleset.id,
    ruleset: toStandaloneRuleset(ruleset),
  }));
}
