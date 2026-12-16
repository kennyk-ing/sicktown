import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  snakeCase,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import { primaryKey, timestamps } from "./columns";

export const players = snakeCase.table("players", {
  id: primaryKey(),
  firstName: text().notNull(),
  lastName: text().notNull(),
  isActive: boolean().default(true).notNull(),
  userId: text()
    .unique()
    .references(() => user.id, { onDelete: "restrict" }),
  ...timestamps,
});

export type Player = typeof players.$inferSelect;

export const tournamentRulesets = snakeCase.table(
  "tournament_rulesets",
  {
    id: primaryKey(),
    name: text().notNull(),
    description: text(),

    playerCapacity: integer().notNull(),
    waitlistCapacity: integer().notNull(),

    buyInAmount: integer().notNull(),
    buyInVipContribution: integer().notNull(),
    buyInChips: integer().notNull(),

    rebuyLimit: integer(),

    lockedAt: timestamp({ withTimezone: true }),
    retiredAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // Ruleset names must be unique regardless of capitalization,
    // including retired rulesets. Preserve the original capitalization.
    uniqueIndex("tournament_rulesets_name_lower_unique").on(
      sql`lower(${t.name})`,
    ),

    // Prevent empty or space-only ruleset names.
    check("ruleset_name", sql`btrim(${t.name}) <> ''`),

    // A tournament requires at least two available seats.
    check("ruleset_capacity", sql`${t.playerCapacity} >= 2`),

    // A capacity of zero disables the waitlist.
    check("ruleset_waitlist", sql`${t.waitlistCapacity} >= 0`),

    // Monetary amounts are stored in whole dollars. Free tournaments are allowed.
    check("ruleset_buy_in", sql`${t.buyInAmount} >= 0`),

    // The VIP contribution cannot exceed the buy-in.
    // The remaining amount funds the tournament prize pool.
    check(
      "ruleset_vip_contribution",
      sql`${t.buyInVipContribution} between 0 and ${t.buyInAmount}`,
    ),

    // Every player must receive a positive starting chip stack.
    check("ruleset_chips", sql`${t.buyInChips} > 0`),

    // NULL allows unlimited rebuys. Zero prohibits counted rebuys.
    // Exempt rebuy types do not count toward this limit.
    check("ruleset_rebuy_limit", sql`${t.rebuyLimit} >= 0`),
  ],
);

export type TournamentRuleset = typeof tournamentRulesets.$inferSelect;

export const rulesetRebuyTypes = snakeCase.table(
  "ruleset_rebuy_types",
  {
    id: primaryKey(),

    // Each rebuy type belongs to one specific ruleset.
    rulesetId: uuid()
      .notNull()
      .references(() => tournamentRulesets.id, { onDelete: "cascade" }),

    name: text().notNull(),
    description: text(),

    amount: integer().notNull(),
    vipContribution: integer().notNull(),
    chips: integer().notNull(),

    countsTowardTournamentLimit: boolean().notNull(),
    countsTowardSeasonLimit: boolean().notNull(),

    ...timestamps,
  },
  (t) => [
    // Rebuy names must be unique within each ruleset, regardless of capitalization.
    uniqueIndex("ruleset_rebuy_types_ruleset_id_name_lower_unique").on(
      t.rulesetId,
      sql`lower(${t.name})`,
    ),

    // Prevent empty or space-only rebuy names.
    check("rebuy_type_name", sql`btrim(${t.name}) <> ''`),

    // Prices are in whole dollars. Zero allows a free rebuy.
    check("rebuy_type_amount", sql`${t.amount} >= 0`),

    // The VIP contribution cannot exceed the rebuy amount.
    // The remainder goes to the tournament prize pool.
    check(
      "rebuy_type_vip_contribution",
      sql`${t.vipContribution} between 0 and ${t.amount}`,
    ),

    // A rebuy must put chips back into play.
    check("rebuy_type_chips", sql`${t.chips} > 0`),
  ],
);

export type RulesetRebuyType = typeof rulesetRebuyTypes.$inferSelect;

export const rulesetAddOnTypes = snakeCase.table(
  "ruleset_add_on_types",
  {
    id: primaryKey(),

    // Each add-on type belongs to one specific ruleset.
    rulesetId: uuid()
      .notNull()
      .references(() => tournamentRulesets.id, { onDelete: "cascade" }),

    name: text().notNull(),
    description: text(),

    amount: integer().notNull(),
    vipContribution: integer().notNull(),
    chips: integer().notNull(),

    ...timestamps,
  },
  (t) => [
    // Add-on names must be unique within each ruleset, regardless of capitalization.
    uniqueIndex("ruleset_add_on_types_ruleset_id_name_lower_unique").on(
      t.rulesetId,
      sql`lower(${t.name})`,
    ),

    // Prevent empty or space-only add-on names.
    check("add_on_type_name", sql`btrim(${t.name}) <> ''`),

    // Prices are in whole dollars. Zero allows a free add-on.
    check("add_on_type_amount", sql`${t.amount} >= 0`),

    // The VIP contribution cannot exceed the add-on price.
    // The remainder goes to the tournament prize pool.
    check(
      "add_on_type_vip_contribution",
      sql`${t.vipContribution} between 0 and ${t.amount}`,
    ),

    // An add-on must increase the player's chip stack.
    check("add_on_type_chips", sql`${t.chips} > 0`),
  ],
);

export type RulesetAddOnType = typeof rulesetAddOnTypes.$inferSelect;

export const rulesetChipBonusTypes = snakeCase.table(
  "ruleset_chip_bonus_types",
  {
    id: primaryKey(),

    // Each bonus type belongs to one specific ruleset.
    rulesetId: uuid()
      .notNull()
      .references(() => tournamentRulesets.id, { onDelete: "cascade" }),

    name: text().notNull(),
    chips: integer().notNull(),

    ...timestamps,
  },
  (t) => [
    // Bonus names must be unique within each ruleset, regardless of capitalization.
    uniqueIndex("ruleset_chip_bonus_types_ruleset_id_name_lower_unique").on(
      t.rulesetId,
      sql`lower(${t.name})`,
    ),

    // Prevent empty or space-only bonus names.
    check("chip_bonus_type_name", sql`btrim(${t.name}) <> ''`),

    // Each award must add chips to the player's stack.
    check("chip_bonus_type_chips", sql`${t.chips} > 0`),
  ],
);

export type RulesetChipBonusType = typeof rulesetChipBonusTypes.$inferSelect;

export const rulesetPayoutTiers = snakeCase.table(
  "ruleset_payout_tiers",
  {
    id: primaryKey(),

    // Each payout tier belongs to one specific ruleset.
    rulesetId: uuid()
      .notNull()
      .references(() => tournamentRulesets.id, { onDelete: "cascade" }),

    minimumPlayers: integer().notNull(),

    // Ordered by finishing place, starting with first. 10,000 = 100%.
    payoutBasisPoints: integer().array().notNull(),

    ...timestamps,
  },
  (t) => [
    // Each attendance threshold can have only one payout distribution.
    unique().on(t.rulesetId, t.minimumPlayers),

    // A tournament requires at least two players.
    check("payout_tier_minimum_players", sql`${t.minimumPlayers} >= 2`),

    // Payouts must be a single list of finishing places.
    check(
      "payout_tier_dimensions",
      sql`array_ndims(${t.payoutBasisPoints}) = 1`,
    ),

    // Pay at least one place and no more than the tier's minimum attendance.
    check(
      "payout_tier_places",
      sql`cardinality(${t.payoutBasisPoints}) between 1 and ${t.minimumPlayers}`,
    ),

    // Each paid place needs a positive share up to 100%. Reject NULL entries.
    check(
      "payout_tier_shares",
      sql`(0 < all(${t.payoutBasisPoints}) and 10000 >= all(${t.payoutBasisPoints})) is true`,
    ),

    // Allocate exactly 100% of the prize pool across all paid places.
    check(
      "payout_tier_total",
      sql`public.payout_total_bps(${t.payoutBasisPoints}) = 10000`,
    ),
  ],
);

export type RulesetPayoutTier = typeof rulesetPayoutTiers.$inferSelect;
