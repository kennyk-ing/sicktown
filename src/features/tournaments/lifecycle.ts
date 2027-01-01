import type { TournamentStatus } from "#/db/schema";
import type { RulesetInput } from "#/features/rulesets/schemas";
import type { TournamentAction } from "./schemas";

const transitions: Record<
  TournamentStatus,
  Partial<Record<TournamentAction, TournamentStatus>>
> = {
  draft: {
    publish: "scheduled",
  },
  scheduled: {
    unpublish: "draft",
    postpone: "postponed",
    cancel: "cancelled",
  },
  postponed: {
    unpublish: "draft",
    reschedule: "scheduled",
    cancel: "cancelled",
  },
  cancelled: {
    restore: "draft",
  },
};

export function getNextTournamentStatus(
  status: TournamentStatus,
  action: TournamentAction,
): TournamentStatus | null {
  return transitions[status][action] ?? null;
}

export function canEditTournament(status: TournamentStatus): boolean {
  return status === "draft" || status === "scheduled" || status === "postponed";
}

export function canDeleteTournament(status: TournamentStatus): boolean {
  return status === "draft" || status === "cancelled";
}

export function isTournamentVisible(status: TournamentStatus): boolean {
  return status !== "draft";
}

// Standalone tournaments contribute nothing to the VIP pot.
// Any purchase revenue therefore requires a payout structure.
export function isStandaloneRulesetEligible(ruleset: RulesetInput): boolean {
  if (ruleset.payoutTiers.length > 0) return true;

  const purchases = [
    ruleset.buyIn,
    ...ruleset.rebuys.options,
    ...ruleset.addOns,
  ];

  return purchases.every((purchase) => purchase.amount === 0);
}
