import { inArray, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import { primaryKey, timestamps } from "./columns";

export const players = snakeCase.table(
  "players",
  {
    id: primaryKey(),
    firstName: text().notNull(),
    lastName: text().notNull(),
    bannedAt: timestamp({ withTimezone: true }),
    banVersion: integer().default(1).notNull(),
    userId: text()
      .unique()
      .references(() => user.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (t) => [check("players_ban_version", sql`${t.banVersion} >= 1`)],
);

export type Player = typeof players.$inferSelect;

export const auditActions = [
  "roleChanged",
  "accountSuspended",
  "accountRestored",
  "playerBanned",
  "playerReinstated",
] as const;

export type AuditAction = (typeof auditActions)[number];

export const auditLogs = snakeCase.table(
  "audit_logs",
  {
    id: primaryKey(),
    createdAt: timestamps.createdAt,

    actorId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    targetId: text().references(() => user.id, { onDelete: "restrict" }),
    targetPlayerId: uuid().references(() => players.id, {
      onDelete: "restrict",
    }),

    action: text({ enum: auditActions }).notNull(),
    previousValue: jsonb(),
    newValue: jsonb(),
    reason: text(),
  },
  (t) => [
    check("audit_logs_action", inArray(t.action, [...auditActions])),

    // A player can be banned even if they don't have an account.
    check(
      "audit_logs_target",
      sql`CASE
        WHEN ${t.action} IN ('playerBanned', 'playerReinstated')
          THEN ${t.targetPlayerId} IS NOT NULL AND ${t.targetId} IS NULL
        ELSE ${t.targetId} IS NOT NULL AND ${t.targetPlayerId} IS NULL
      END`,
    ),

    check(
      "audit_logs_reason",
      sql`char_length(${t.reason}) <= 500
        AND ${t.reason} ~ '[^[:space:]]'`,
    ),

    check(
      "audit_logs_reason_required",
      sql`${t.action} NOT IN ('accountSuspended', 'playerBanned', 'playerReinstated') OR ${t.reason} IS NOT NULL`,
    ),

    check(
      "audit_logs_previous_value",
      sql`jsonb_typeof(${t.previousValue}) = 'object'`,
    ),

    check("audit_logs_new_value", sql`jsonb_typeof(${t.newValue}) = 'object'`),
  ],
);

export type AuditLog = typeof auditLogs.$inferSelect;

export const rulesets = snakeCase.table(
  "rulesets",
  {
    id: primaryKey(),
    name: text().notNull(),
    description: text(),

    minimumPlayers: integer().notNull(),
    playerCapacity: integer().notNull(),
    waitlistCapacity: integer().notNull(),

    buyInAmount: integer().notNull(),
    buyInVipContribution: integer().notNull(),
    buyInChips: integer().notNull(),

    rebuyLimit: integer(),

    // Prevent stale edits from overwriting newer configuration changes.
    version: integer().default(1).notNull(),

    lockedAt: timestamp({ withTimezone: true }),
    retiredAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // Ruleset names must be unique regardless of capitalization,
    // including retired rulesets. Preserve the original capitalization.
    uniqueIndex("rulesets_name_lower_unique").on(sql`lower(${t.name})`),

    // Prevent empty or space-only ruleset names.
    check("rulesets_name", sql`btrim(${t.name}) <> ''`),

    // A tournament requires at least two players.
    check("rulesets_minimum_players", sql`${t.minimumPlayers} >= 2`),

    // Capacity must accommodate the minimum attendance.
    check("rulesets_capacity", sql`${t.playerCapacity} >= ${t.minimumPlayers}`),

    // A capacity of zero disables the waitlist.
    check("rulesets_waitlist", sql`${t.waitlistCapacity} >= 0`),

    // Monetary amounts are stored in whole dollars. Free tournaments are allowed.
    check("rulesets_buy_in", sql`${t.buyInAmount} >= 0`),

    // The VIP contribution cannot exceed the buy-in.
    // The remaining amount funds the tournament prize pool.
    check(
      "rulesets_vip_contribution",
      sql`${t.buyInVipContribution} between 0 and ${t.buyInAmount}`,
    ),

    // Every player must receive a positive starting chip stack.
    check("rulesets_chips", sql`${t.buyInChips} > 0`),

    // NULL allows unlimited rebuys. Zero prohibits counted rebuys.
    // Exempt rebuy options do not count toward this limit.
    check("rulesets_rebuy_limit", sql`${t.rebuyLimit} >= 0`),

    check("rulesets_version", sql`${t.version} >= 1`),
  ],
);

export type Ruleset = typeof rulesets.$inferSelect;

export const rebuyOptions = snakeCase.table(
  "rebuy_options",
  {
    id: primaryKey(),

    // Each rebuy option belongs to one specific ruleset.
    rulesetId: uuid()
      .notNull()
      .references(() => rulesets.id, { onDelete: "cascade" }),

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
    uniqueIndex("rebuy_options_ruleset_id_name_lower_unique").on(
      t.rulesetId,
      sql`lower(${t.name})`,
    ),

    // Prevent empty or space-only rebuy names.
    check("rebuy_options_name", sql`btrim(${t.name}) <> ''`),

    // Prices are in whole dollars. Zero allows a free rebuy.
    check("rebuy_options_amount", sql`${t.amount} >= 0`),

    // The VIP contribution cannot exceed the rebuy amount.
    // The remainder goes to the tournament prize pool.
    check(
      "rebuy_options_vip_contribution",
      sql`${t.vipContribution} between 0 and ${t.amount}`,
    ),

    // A rebuy must put chips back into play.
    check("rebuy_options_chips", sql`${t.chips} > 0`),
  ],
);

export type RebuyOption = typeof rebuyOptions.$inferSelect;

export const addOnOptions = snakeCase.table(
  "add_on_options",
  {
    id: primaryKey(),

    // Each add-on option belongs to one specific ruleset.
    rulesetId: uuid()
      .notNull()
      .references(() => rulesets.id, { onDelete: "cascade" }),

    name: text().notNull(),
    description: text(),

    amount: integer().notNull(),
    vipContribution: integer().notNull(),
    chips: integer().notNull(),

    ...timestamps,
  },
  (t) => [
    // Add-on names must be unique within each ruleset, regardless of capitalization.
    uniqueIndex("add_on_options_ruleset_id_name_lower_unique").on(
      t.rulesetId,
      sql`lower(${t.name})`,
    ),

    // Prevent empty or space-only add-on names.
    check("add_on_options_name", sql`btrim(${t.name}) <> ''`),

    // Prices are in whole dollars. Zero allows a free add-on.
    check("add_on_options_amount", sql`${t.amount} >= 0`),

    // The VIP contribution cannot exceed the add-on price.
    // The remainder goes to the tournament prize pool.
    check(
      "add_on_options_vip_contribution",
      sql`${t.vipContribution} between 0 and ${t.amount}`,
    ),

    // An add-on must increase the player's chip stack.
    check("add_on_options_chips", sql`${t.chips} > 0`),
  ],
);

export type AddOnOption = typeof addOnOptions.$inferSelect;

export const bonusOptions = snakeCase.table(
  "bonus_options",
  {
    id: primaryKey(),

    // Each bonus option belongs to one specific ruleset.
    rulesetId: uuid()
      .notNull()
      .references(() => rulesets.id, { onDelete: "cascade" }),

    name: text().notNull(),
    chips: integer().notNull(),

    ...timestamps,
  },
  (t) => [
    // Bonus names must be unique within each ruleset, regardless of capitalization.
    uniqueIndex("bonus_options_ruleset_id_name_lower_unique").on(
      t.rulesetId,
      sql`lower(${t.name})`,
    ),

    // Prevent empty or space-only bonus names.
    check("bonus_options_name", sql`btrim(${t.name}) <> ''`),

    // Each award must add chips to the player's stack.
    check("bonus_options_chips", sql`${t.chips} > 0`),
  ],
);

export type BonusOption = typeof bonusOptions.$inferSelect;

export const payoutTiers = snakeCase.table(
  "payout_tiers",
  {
    id: primaryKey(),

    // Each payout tier belongs to one specific ruleset.
    rulesetId: uuid()
      .notNull()
      .references(() => rulesets.id, { onDelete: "cascade" }),

    minimumPlayers: integer().notNull(),

    // Ordered by finishing place, starting with first. 10,000 = 100%.
    payoutBasisPoints: integer().array().notNull(),

    ...timestamps,
  },
  (t) => [
    // Each attendance threshold can have only one payout distribution.
    unique().on(t.rulesetId, t.minimumPlayers),

    // A tournament requires at least two players.
    check("payout_tiers_minimum_players", sql`${t.minimumPlayers} >= 2`),

    // Payouts must be a single list of finishing places.
    check(
      "payout_tiers_dimensions",
      sql`array_ndims(${t.payoutBasisPoints}) = 1`,
    ),

    // Pay at least one place and no more than the tier's minimum attendance.
    check(
      "payout_tiers_places",
      sql`cardinality(${t.payoutBasisPoints}) between 1 and ${t.minimumPlayers}`,
    ),

    // Each paid place needs a positive share up to 100%. Reject NULL entries.
    check(
      "payout_tiers_shares",
      sql`(0 < all(${t.payoutBasisPoints}) and 10000 >= all(${t.payoutBasisPoints})) is true`,
    ),

    // Allocate exactly 100% of the prize pool across all paid places.
    check(
      "payout_tiers_total",
      sql`public.payout_total_bps(${t.payoutBasisPoints}) = 10000`,
    ),
  ],
);

export type PayoutTier = typeof payoutTiers.$inferSelect;

export const tournamentStatuses = [
  "draft",
  "scheduled",
  "postponed",
  "cancelled",
] as const;

export type TournamentStatus = (typeof tournamentStatuses)[number];

export const tournaments = snakeCase.table(
  "tournaments",
  {
    id: primaryKey(),
    name: text(),
    description: text(),

    status: text({ enum: tournamentStatuses }).default("draft").notNull(),
    scheduledAt: timestamp({ withTimezone: true }),

    rulesetId: uuid().references(() => rulesets.id, {
      onDelete: "restrict",
    }),

    // Prevent stale edits from overwriting newer tournament changes.
    version: integer().default(1).notNull(),

    ...timestamps,
  },
  (t) => [
    index("tournaments_ruleset_id_idx").on(t.rulesetId),

    check("tournaments_status", inArray(t.status, [...tournamentStatuses])),

    check("tournaments_name", sql`${t.name} ~ '[^[:space:]]'`),

    check("tournaments_description", sql`${t.description} ~ '[^[:space:]]'`),

    // Only drafts may have an incomplete schedule or ruleset assignment.
    check(
      "tournaments_schedule",
      sql`${t.status} = 'draft' OR ${t.scheduledAt} IS NOT NULL`,
    ),

    check(
      "tournaments_ruleset",
      sql`${t.status} = 'draft' OR ${t.rulesetId} IS NOT NULL`,
    ),

    check("tournaments_version", sql`${t.version} >= 1`),
  ],
);

export type Tournament = typeof tournaments.$inferSelect;

export const tournamentHistoryActions = [
  "published",
  "updated",
  "rulesetUpdated",
  "postponed",
  "rescheduled",
  "cancelled",
] as const;

export type TournamentHistoryAction = (typeof tournamentHistoryActions)[number];

export const tournamentHistory = snakeCase.table(
  "tournament_history",
  {
    id: primaryKey(),

    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),

    actorId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),

    action: text({ enum: tournamentHistoryActions }).notNull(),

    // Preserve the tournament configuration as players saw it at the time.
    snapshot: jsonb().notNull(),

    reason: text(),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    index("tournament_history_tournament_id_created_at_idx").on(
      t.tournamentId,
      t.createdAt,
    ),

    check(
      "tournament_history_action",
      inArray(t.action, [...tournamentHistoryActions]),
    ),

    check(
      "tournament_history_snapshot",
      sql`jsonb_typeof(${t.snapshot}) = 'object'`,
    ),

    check(
      "tournament_history_reason",
      sql`char_length(${t.reason}) <= 500
        AND ${t.reason} ~ '[^[:space:]]'`,
    ),
  ],
);

export type TournamentHistoryEntry = typeof tournamentHistory.$inferSelect;
