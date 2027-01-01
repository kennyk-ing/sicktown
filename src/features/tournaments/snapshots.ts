import { z } from "zod";
import type { Tournament } from "#/db/schema";
import type { RulesetInput } from "#/features/rulesets/schemas";

// Keep historical snapshot formats independent of current editing rules.
const purchaseSchema = z.strictObject({
  amount: z.int32().nonnegative(),
  chips: z.int32().positive(),
});

const purchaseOptionSchema = purchaseSchema.extend({
  name: z.string(),
  description: z.string().nullable(),
});

const standaloneRulesetV1Schema = z.strictObject({
  name: z.string(),
  description: z.string().nullable(),

  playerLimits: z.strictObject({
    min: z.int32().positive(),
    cap: z.int32().positive(),
    waitlist: z.int32().nonnegative(),
  }),

  buyIn: purchaseSchema,

  rebuys: z.strictObject({
    limit: z.int32().nonnegative().nullable(),
    options: z.array(
      purchaseOptionSchema.extend({
        countsToward: z.strictObject({
          tournament: z.boolean(),
        }),
      }),
    ),
  }),

  addOns: z.array(purchaseOptionSchema),

  bonuses: z.array(
    z.strictObject({
      name: z.string(),
      chips: z.int32().positive(),
    }),
  ),

  payoutTiers: z.array(
    z.strictObject({
      minPlayers: z.int32().positive(),
      basisPoints: z.array(z.int32().positive()),
    }),
  ),
});

export type StandaloneRuleset = z.infer<typeof standaloneRulesetV1Schema>;

const tournamentSnapshotV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.string().nullable(),
  description: z.string().nullable(),
  scheduledAt: z.iso.datetime(),
  ruleset: standaloneRulesetV1Schema,
});

export const tournamentSnapshotSchema = tournamentSnapshotV1Schema;

export type TournamentSnapshot = z.infer<typeof tournamentSnapshotSchema>;

// Standalone tournaments put the entire purchase amount into the prize pool.
// Season limits and VIP contributions do not apply.
export function toStandaloneRuleset(ruleset: RulesetInput): StandaloneRuleset {
  return {
    name: ruleset.name,
    description: ruleset.description,

    playerLimits: {
      min: ruleset.playerLimits.min,
      cap: ruleset.playerLimits.cap,
      waitlist: ruleset.playerLimits.waitlist,
    },

    buyIn: {
      amount: ruleset.buyIn.amount,
      chips: ruleset.buyIn.chips,
    },

    rebuys: {
      limit: ruleset.rebuys.limit,
      options: ruleset.rebuys.options.map((option) => ({
        name: option.name,
        description: option.description,
        amount: option.amount,
        chips: option.chips,
        countsToward: {
          tournament: option.countsToward.tournament,
        },
      })),
    },

    addOns: ruleset.addOns.map((option) => ({
      name: option.name,
      description: option.description,
      amount: option.amount,
      chips: option.chips,
    })),

    bonuses: ruleset.bonuses.map((bonus) => ({
      name: bonus.name,
      chips: bonus.chips,
    })),

    payoutTiers: ruleset.payoutTiers.map((tier) => ({
      minPlayers: tier.minPlayers,
      basisPoints: [...tier.basisPoints],
    })),
  };
}

type SnapshotTournament = Pick<Tournament, "name" | "description"> & {
  scheduledAt: Date;
};

export function createTournamentSnapshot(
  tournament: SnapshotTournament,
  ruleset: RulesetInput,
): TournamentSnapshot {
  return tournamentSnapshotSchema.parse({
    schemaVersion: 1,
    name: tournament.name,
    description: tournament.description,
    scheduledAt: tournament.scheduledAt.toISOString(),
    ruleset: toStandaloneRuleset(ruleset),
  });
}
