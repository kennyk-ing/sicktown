import type { db } from "#/db/index.server";
import {
  addOnOptions,
  bonusOptions,
  payoutTiers,
  rebuyOptions,
  rulesets,
  tournaments,
} from "#/db/schema";

type Database = typeof db;

export async function createTournamentRuleset(database: Database) {
  const [ruleset] = await database
    .insert(rulesets)
    .values({
      name: "Standard tournament rules",
      description: "Standard configuration for league tournaments.",
      minimumPlayers: 12,
      playerCapacity: 30,
      waitlistCapacity: 5,
      buyInAmount: 50,
      buyInVipContribution: 10,
      buyInChips: 10000,
      rebuyLimit: 1,
    })
    .returning();

  await database.insert(rebuyOptions).values([
    {
      rulesetId: ruleset.id,
      name: "Standard rebuy",
      amount: 40,
      vipContribution: 5,
      chips: 10000,
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: true,
    },
    {
      rulesetId: ruleset.id,
      name: "Royalty Rebuy",
      amount: 80,
      vipContribution: 10,
      chips: 10000,
      countsTowardTournamentLimit: false,
      countsTowardSeasonLimit: false,
    },
  ]);

  await database.insert(addOnOptions).values({
    rulesetId: ruleset.id,
    name: "Extra chips",
    amount: 20,
    vipContribution: 5,
    chips: 5000,
  });

  await database.insert(bonusOptions).values({
    rulesetId: ruleset.id,
    name: "Early arrival",
    chips: 500,
  });

  await database.insert(payoutTiers).values([
    {
      rulesetId: ruleset.id,
      minimumPlayers: 12,
      payoutBasisPoints: [6000, 4000],
    },
    {
      rulesetId: ruleset.id,
      minimumPlayers: 20,
      payoutBasisPoints: [5000, 3000, 2000],
    },
  ]);

  return ruleset;
}

type PublishedTournamentOptions = {
  actorId: string;
  rulesetId: string;
  name?: string | null;
  description?: string | null;
  scheduledAt?: Date;
};

export async function createPublishedTournament(
  database: Database,
  {
    actorId,
    rulesetId,
    name = "Winter Classic",
    description = null,
    scheduledAt = new Date("2099-01-17T02:00:00Z"),
  }: PublishedTournamentOptions,
) {
  const [draft] = await database
    .insert(tournaments)
    .values({
      name,
      description,
      scheduledAt,
      rulesetId,
    })
    .returning();

  // Load server modules after Playwright has configured the test database.
  // Publishing through the service creates a real history snapshot.
  const { transitionTournament } = await import(
    "#/features/tournaments/lifecycle.server"
  );

  const input = {
    id: draft.id,
    version: draft.version,
    action: "publish",
    reason: null,
  } as const;

  let result = await transitionTournament(input, actorId);

  if (result.status === "confirmation-required") {
    result = await transitionTournament(
      {
        ...input,
        confirmedSchedule: { scheduledAt, ...result.warnings },
      },
      actorId,
    );
  }

  if (result.status !== "transitioned") {
    throw new Error(`Unable to publish test tournament: ${result.status}`);
  }

  return {
    ...draft,
    status: result.tournamentStatus,
    version: result.version,
  };
}
