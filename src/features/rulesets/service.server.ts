import { asc, sql } from "drizzle-orm";
import { db } from "#/db/index.server";
import { rulesets } from "#/db/schema";

export const listRulesets = async () => {
  return db
    .select({
      id: rulesets.id,
      name: rulesets.name,
      description: rulesets.description,
      buyInAmount: rulesets.buyInAmount,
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

export const findRulesetById = async (rulesetId: string) => {
  const ruleset = await db.query.rulesets.findFirst({
    where: { id: rulesetId },
    with: {
      rebuyOptions: {
        orderBy: (t) => asc(sql`lower(${t.name})`),
      },
      addOnOptions: {
        orderBy: (t) => asc(sql`lower(${t.name})`),
      },
      chipBonusOptions: {
        orderBy: (t) => asc(sql`lower(${t.name})`),
      },
      payoutTiers: {
        orderBy: { minimumPlayers: "asc" },
      },
    },
  });

  return ruleset ?? null;
};
