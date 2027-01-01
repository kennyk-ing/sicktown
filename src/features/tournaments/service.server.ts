import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, ne } from "drizzle-orm";
import { hasPermission } from "#/auth/permissions";
import type { Role } from "#/auth/roles";
import { db, type Transaction } from "#/db/index.server";
import { rulesets, tournaments } from "#/db/schema";
import { readRuleset } from "#/features/rulesets/service.server";
import { recordTournamentHistory } from "./history.server";
import { canEditTournament, isStandaloneRulesetEligible } from "./lifecycle";
import { getSchedulingWarnings } from "./scheduling";
import {
  type CreateTournamentInput,
  publicationRequirementsSchema,
  type UpdateTournamentInput,
} from "./schemas";
import { createTournamentSnapshot } from "./snapshots";

function visibilityFilter(role: Role) {
  // Drizzle omits undefined conditions, allowing administrators
  // to retrieve tournaments regardless of publication status.
  if (hasPermission(role, { tournament: ["manage"] })) {
    return undefined;
  }

  return ne(tournaments.status, "draft");
}

export const listTournaments = (role: Role) =>
  db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      description: tournaments.description,
      status: tournaments.status,
      scheduledAt: tournaments.scheduledAt,
    })
    .from(tournaments)
    .where(visibilityFilter(role))
    .orderBy(asc(tournaments.scheduledAt), asc(tournaments.id));

export const findTournamentById = async (tournamentId: string, role: Role) => {
  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(and(eq(tournaments.id, tournamentId), visibilityFilter(role)));

  return tournament ?? null;
};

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
    confirmSchedule,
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

    // Avoid unnecessary version changes and empty history entries.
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

      // Only check scheduling warnings when the date or time changes.
      if (scheduleChanged && !confirmSchedule) {
        const warning = await checkSchedule(
          tx,
          id,
          requirements.data.scheduledAt,
        );

        if (warning) return warning;
      }

      await recordTournamentHistory(tx, {
        tournamentId: id,
        actorId,
        action: "updated",
        reason,
        snapshot: createTournamentSnapshot(
          {
            name,
            description,
            scheduledAt: requirements.data.scheduledAt,
          },
          assignment.ruleset,
        ),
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
