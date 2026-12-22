import type {
  AddOnOption as DbAddOnOption,
  BonusOption as DbBonusOption,
  PayoutTier as DbPayoutTier,
  RebuyOption as DbRebuyOption,
  Ruleset as DbRuleset,
} from "#/db/schema";
import type { Ruleset, RulesetInput } from "./schemas";

// Complete database record, including all related options and payout tiers.
export type DbRulesetRecord = DbRuleset & {
  rebuyOptions: DbRebuyOption[];
  addOnOptions: DbAddOnOption[];
  bonusOptions: DbBonusOption[];
  payoutTiers: DbPayoutTier[];
};

type GeneratedFields = "id" | "createdAt" | "updatedAt";

// The service supplies the parent ID when inserting child records.
type ChildInput<T> = Omit<T, GeneratedFields | "rulesetId">;

export type DbRulesetInput = Omit<
  DbRuleset,
  GeneratedFields | "version" | "lockedAt" | "retiredAt"
> & {
  rebuyOptions: ChildInput<DbRebuyOption>[];
  addOnOptions: ChildInput<DbAddOnOption>[];
  bonusOptions: ChildInput<DbBonusOption>[];
  payoutTiers: ChildInput<DbPayoutTier>[];
};

// Group database columns into the application-facing ruleset model.
export function toRuleset(record: DbRulesetRecord): Ruleset {
  return {
    id: record.id,
    name: record.name,
    description: record.description,

    playerLimits: {
      min: record.minimumPlayers,
      cap: record.playerCapacity,
      waitlist: record.waitlistCapacity,
    },

    buyIn: {
      amount: record.buyInAmount,
      vipContribution: record.buyInVipContribution,
      chips: record.buyInChips,
    },

    rebuys: {
      limit: record.rebuyLimit,
      options: record.rebuyOptions.map(
        ({
          countsTowardTournamentLimit,
          countsTowardSeasonLimit,
          ...option
        }) => ({
          ...option,
          countsToward: {
            tournament: countsTowardTournamentLimit,
            season: countsTowardSeasonLimit,
          },
        }),
      ),
    },

    addOns: record.addOnOptions,
    bonuses: record.bonusOptions,

    payoutTiers: record.payoutTiers.map(
      ({ minimumPlayers, payoutBasisPoints, ...tier }) => ({
        ...tier,
        minPlayers: minimumPlayers,
        basisPoints: payoutBasisPoints,
      }),
    ),

    version: record.version,
    lockedAt: record.lockedAt,
    retiredAt: record.retiredAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

// Explicitly select writable properties so stored records can also be copied
// without carrying their identifiers or timestamps into new records.
export function toDbRuleset(input: RulesetInput): DbRulesetInput {
  return {
    name: input.name,
    description: input.description,

    minimumPlayers: input.playerLimits.min,
    playerCapacity: input.playerLimits.cap,
    waitlistCapacity: input.playerLimits.waitlist,

    buyInAmount: input.buyIn.amount,
    buyInVipContribution: input.buyIn.vipContribution,
    buyInChips: input.buyIn.chips,

    rebuyLimit: input.rebuys.limit,

    rebuyOptions: input.rebuys.options.map((option) => ({
      name: option.name,
      description: option.description,
      amount: option.amount,
      vipContribution: option.vipContribution,
      chips: option.chips,
      countsTowardTournamentLimit: option.countsToward.tournament,
      countsTowardSeasonLimit: option.countsToward.season,
    })),

    addOnOptions: input.addOns.map((option) => ({
      name: option.name,
      description: option.description,
      amount: option.amount,
      vipContribution: option.vipContribution,
      chips: option.chips,
    })),

    bonusOptions: input.bonuses.map((option) => ({
      name: option.name,
      chips: option.chips,
    })),

    payoutTiers: input.payoutTiers.map((tier) => ({
      minimumPlayers: tier.minPlayers,
      payoutBasisPoints: tier.basisPoints,
    })),
  };
}
