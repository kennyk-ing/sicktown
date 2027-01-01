import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, ne } from "drizzle-orm";
import { hasPermission } from "#/auth/permissions";
import type { Role } from "#/auth/roles";
import { db, type Transaction } from "#/db/index.server";
import { rulesets, tournaments } from "#/db/schema";
import { readRuleset } from "#/features/rulesets/service.server";
import { isStandaloneRulesetEligible } from "./lifecycle";
import type { CreateTournamentInput, UpdateTournamentInput } from "./schemas";

function visibilityFilter(role: Role) {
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

async function validateRulesetAssignment(
  tx: Transaction,
  rulesetId: string | null,
) {
  if (!rulesetId) return null;

  // Keep the ruleset available and unchanged while assigning it.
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

  return null;
}

export const createTournament = async (input: CreateTournamentInput) =>
  db.transaction(async (tx) => {
    const error = await validateRulesetAssignment(tx, input.rulesetId);

    if (error) return error;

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

export const updateTournamentDraft = async (input: UpdateTournamentInput) => {
  const { id, version, name, description, scheduledAt, rulesetId } = input;

  return db.transaction(async (tx) => {
    // Lock the ruleset before the tournament. Ruleset edits will use
    // the same order when updating affected tournament history.
    const error = await validateRulesetAssignment(tx, rulesetId);

    if (error) return error;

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

    if (current.status !== "draft") {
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

    if (isDeepStrictEqual(stored, proposed)) {
      return { status: "unchanged", id, version } as const;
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
