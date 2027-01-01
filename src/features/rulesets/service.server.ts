import { isDeepStrictEqual } from "node:util";
import {
  and,
  asc,
  DrizzleQueryError,
  eq,
  inArray,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { DatabaseError } from "pg";
import { db, type Transaction } from "#/db/index.server";
import {
  addOnOptions,
  bonusOptions,
  payoutTiers,
  rebuyOptions,
  rulesets,
  tournaments,
} from "#/db/schema";
import {
  recordRulesetChanges,
  reviewRulesetChanges,
} from "#/features/tournaments/ruleset-changes.server";
import { type DbRulesetInput, toDbRuleset, toRuleset } from "./mapping.server";
import type {
  DeleteRulesetInput,
  Ruleset,
  RulesetInput,
  SetRulesetRetiredInput,
  UpdateRulesetInput,
} from "./schemas";

function isRulesetNameTakenError(error: unknown): boolean {
  // Drizzle wraps PostgreSQL errors. Check the original constraint
  // because child records also have uniqueness requirements.
  const cause = error instanceof DrizzleQueryError ? error.cause : error;

  return (
    cause instanceof DatabaseError &&
    cause.code === "23505" &&
    cause.constraint === "rulesets_name_lower_unique"
  );
}

export const listRulesets = async () => {
  return db
    .select({
      id: rulesets.id,
      name: rulesets.name,
      description: rulesets.description,
      buyIn: {
        amount: rulesets.buyInAmount,
      },
      lockedAt: rulesets.lockedAt,
      retiredAt: rulesets.retiredAt,
      updatedAt: rulesets.updatedAt,
    })
    .from(rulesets)
    .orderBy(
      asc(sql`${rulesets.retiredAt} is not null`),
      asc(sql`lower(${rulesets.name})`),
    );
};

export const findRulesetById = (rulesetId: string) =>
  readRuleset(db, rulesetId);

// Ruleset names and option names are sorted without regard to capitalization.
function orderByName(table: { name: SQLWrapper }) {
  return asc(sql`lower(${table.name})`);
}

// Keep the same option and payout ordering wherever we load a complete
// ruleset, including tournament previews and historical snapshots.
const rulesetRelations = {
  rebuyOptions: {
    orderBy: orderByName,
  },
  addOnOptions: {
    orderBy: orderByName,
  },
  bonusOptions: {
    orderBy: orderByName,
  },
  payoutTiers: {
    orderBy: { minimumPlayers: "asc" },
  },
} as const;

export async function readRuleset(
  client: Pick<typeof db, "query">,
  rulesetId: string,
): Promise<Ruleset | null> {
  const record = await client.query.rulesets.findFirst({
    where: { id: rulesetId },
    with: rulesetRelations,
  });

  return record ? toRuleset(record) : null;
}

export async function listActiveRulesets(): Promise<Ruleset[]> {
  const records = await db.query.rulesets.findMany({
    where: {
      retiredAt: { isNull: true },
    },
    orderBy: orderByName,
    with: rulesetRelations,
  });

  return records.map(toRuleset);
}

type Collections = Pick<
  DbRulesetInput,
  "rebuyOptions" | "addOnOptions" | "bonusOptions" | "payoutTiers"
>;

function splitRuleset(input: DbRulesetInput) {
  const { rebuyOptions, addOnOptions, bonusOptions, payoutTiers, ...parent } =
    input;

  return {
    parent,
    children: { rebuyOptions, addOnOptions, bonusOptions, payoutTiers },
  };
}

async function insertChildren(
  tx: Transaction,
  rulesetId: string,
  children: Collections,
) {
  const {
    rebuyOptions: rebuys,
    addOnOptions: addOns,
    bonusOptions: bonuses,
    payoutTiers: tiers,
  } = children;

  if (rebuys.length > 0) {
    await tx
      .insert(rebuyOptions)
      .values(rebuys.map((option) => ({ ...option, rulesetId })));
  }

  if (addOns.length > 0) {
    await tx
      .insert(addOnOptions)
      .values(addOns.map((option) => ({ ...option, rulesetId })));
  }

  if (bonuses.length > 0) {
    await tx
      .insert(bonusOptions)
      .values(bonuses.map((option) => ({ ...option, rulesetId })));
  }

  if (tiers.length > 0) {
    await tx
      .insert(payoutTiers)
      .values(tiers.map((tier) => ({ ...tier, rulesetId })));
  }
}

export const createRuleset = async (input: RulesetInput) => {
  const { parent, children } = splitRuleset(toDbRuleset(input));

  try {
    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(rulesets)
        .values(parent)
        .returning({ id: rulesets.id });

      await insertChildren(tx, created.id, children);

      return { status: "created", id: created.id } as const;
    });
  } catch (error) {
    if (isRulesetNameTakenError(error)) {
      return { status: "name-taken" } as const;
    }

    throw error;
  }
};

// Options and tiers have no stored display order. Shares within each tier
// must stay in finishing order. Only sort freshly mapped arrays.
function comparableRuleset(input: RulesetInput) {
  const config = toDbRuleset(input);

  const byName = (a: { name: string }, b: { name: string }) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

  config.rebuyOptions.sort(byName);
  config.addOnOptions.sort(byName);
  config.bonusOptions.sort(byName);
  config.payoutTiers.sort((a, b) => a.minimumPlayers - b.minimumPlayers);

  return config;
}

export const updateRuleset = async (
  input: UpdateRulesetInput,
  actorId: string,
) => {
  const { id, version, confirmedTournamentIds, reason } = input;

  try {
    return await db.transaction(async (tx) => {
      // Hold the parent row only while saving. A competing save waits here
      // and then checks the version committed by the previous writer.
      const [current] = await tx
        .select({
          version: rulesets.version,
          lockedAt: rulesets.lockedAt,
          retiredAt: rulesets.retiredAt,
        })
        .from(rulesets)
        .where(eq(rulesets.id, id))
        .for("update");

      if (!current) return { status: "not-found" } as const;
      if (current.lockedAt) return { status: "locked" } as const;
      if (current.retiredAt) return { status: "retired" } as const;
      if (current.version !== version) return { status: "stale" } as const;

      const stored = await readRuleset(tx, id);

      if (!stored) return { status: "not-found" } as const;

      const proposed = comparableRuleset(input);

      if (isDeepStrictEqual(comparableRuleset(stored), proposed)) {
        return { status: "unchanged", id, version } as const;
      }

      // Check assigned tournaments before modifying any configuration.
      // A confirmation request must leave the database untouched.
      const review = await reviewRulesetChanges(tx, id, stored, input);

      if (review.status === "tournament-ineligible") {
        return review;
      }

      if (review.status === "affected") {
        // A tournament may have been published or assigned this ruleset
        // while the administrator was reviewing the confirmation dialog.
        const confirmed = new Set(confirmedTournamentIds);

        const needsConfirmation = review.tournaments.some(
          (tournament) => !confirmed.has(tournament.id),
        );

        if (needsConfirmation) {
          return {
            status: "confirmation-required",
            tournaments: review.tournaments,
          } as const;
        }
      }

      const { parent, children } = splitRuleset(proposed);

      const [updated] = await tx
        .update(rulesets)
        .set({ ...parent, version: version + 1 })
        .where(eq(rulesets.id, id))
        .returning({ version: rulesets.version });

      await tx.delete(rebuyOptions).where(eq(rebuyOptions.rulesetId, id));
      await tx.delete(addOnOptions).where(eq(addOnOptions.rulesetId, id));
      await tx.delete(bonusOptions).where(eq(bonusOptions.rulesetId, id));
      await tx.delete(payoutTiers).where(eq(payoutTiers.rulesetId, id));

      await insertChildren(tx, id, children);

      // Record every affected tournament in the same transaction as
      // the ruleset edit. A history failure must undo the entire change.
      if (review.status === "affected") {
        await recordRulesetChanges(tx, id, input, actorId, reason ?? null);
      }

      return { status: "updated", id, version: updated.version } as const;
    });
  } catch (error) {
    if (isRulesetNameTakenError(error)) {
      return { status: "name-taken" } as const;
    }

    throw error;
  }
};

export const setRulesetRetired = async ({
  id,
  retired,
}: SetRulesetRetiredInput) => {
  return db.transaction(async (tx) => {
    // Tournament assignments acquire this same lock before saving.
    // This prevents assigning a ruleset while it is being retired.
    const [current] = await tx
      .select({
        retiredAt: rulesets.retiredAt,
      })
      .from(rulesets)
      .where(eq(rulesets.id, id))
      .for("update");

    if (!current) {
      return { status: "not-found" } as const;
    }

    const alreadyRetired = current.retiredAt !== null;

    if (alreadyRetired === retired) {
      return { status: "unchanged" } as const;
    }

    if (retired) {
      // Cancelled tournaments preserve their configuration in history
      // and don't require their assigned ruleset to remain active.
      const [assignment] = await tx
        .select({ id: tournaments.id })
        .from(tournaments)
        .where(
          and(
            eq(tournaments.rulesetId, id),
            inArray(tournaments.status, ["draft", "scheduled", "postponed"]),
          ),
        )
        .limit(1);

      if (assignment) {
        return { status: "assigned" } as const;
      }

      // TODO: Prevent retirement while used as the default for
      // an upcoming or active season.
    }

    await tx
      .update(rulesets)
      .set({
        retiredAt: retired ? new Date() : null,
      })
      .where(eq(rulesets.id, id));

    return retired
      ? ({ status: "retired" } as const)
      : ({ status: "restored" } as const);
  });
};

export const deleteRuleset = async ({ id, version }: DeleteRulesetInput) => {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({
        version: rulesets.version,
        lockedAt: rulesets.lockedAt,
      })
      .from(rulesets)
      .where(eq(rulesets.id, id))
      .for("update");

    if (!current) {
      return { status: "not-found" } as const;
    }

    if (current.lockedAt) {
      return { status: "locked" } as const;
    }

    if (current.version !== version) {
      return { status: "stale" } as const;
    }

    // Any tournament reference prevents deletion, including cancelled
    // tournaments. The foreign key also enforces this in PostgreSQL.
    const [reference] = await tx
      .select({ id: tournaments.id })
      .from(tournaments)
      .where(eq(tournaments.rulesetId, id))
      .limit(1);

    if (reference) {
      return { status: "assigned" } as const;
    }

    // TODO: Prevent deletion of rulesets assigned as season defaults.

    // The database automatically removes the associated options and tiers.
    await tx.delete(rulesets).where(eq(rulesets.id, id));

    return { status: "deleted" } as const;
  });
};
