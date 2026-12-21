import { asc, DrizzleQueryError, sql } from "drizzle-orm";
import { DatabaseError } from "pg";
import { db } from "#/db/index.server";
import {
  addOnOptions,
  bonusOptions,
  payoutTiers,
  rebuyOptions,
  rulesets,
} from "#/db/schema";
import { toDbRuleset, toRuleset } from "./mapping.server";
import type { Ruleset, RulesetInput } from "./schemas";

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

export const findRulesetById = async (
  rulesetId: string,
): Promise<Ruleset | null> => {
  const record = await db.query.rulesets.findFirst({
    where: { id: rulesetId },
    with: {
      rebuyOptions: {
        orderBy: (t) => asc(sql`lower(${t.name})`),
      },
      addOnOptions: {
        orderBy: (t) => asc(sql`lower(${t.name})`),
      },
      bonusOptions: {
        orderBy: (t) => asc(sql`lower(${t.name})`),
      },
      payoutTiers: {
        orderBy: { minimumPlayers: "asc" },
      },
    },
  });

  return record ? toRuleset(record) : null;
};

export const createRuleset = async (input: RulesetInput) => {
  const {
    rebuyOptions: rebuys,
    addOnOptions: addOns,
    bonusOptions: bonuses,
    payoutTiers: tiers,
    ...ruleset
  } = toDbRuleset(input);

  try {
    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(rulesets)
        .values(ruleset)
        .returning({ id: rulesets.id });

      const rulesetId = created.id;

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

      return { status: "created", id: rulesetId } as const;
    });
  } catch (error) {
    if (isRulesetNameTakenError(error)) {
      return { status: "name-taken" } as const;
    }

    throw error;
  }
};
