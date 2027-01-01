import {
  formatPercentage,
  formatPlayerRange,
} from "#/features/rulesets/payouts";
import {
  formatLeagueDateTime,
  formatLeagueDateTimeWithZone,
} from "#/lib/league-time";
import type { TournamentSnapshot } from "./snapshots";

export type TournamentChange = {
  label: string;
  previous: string | null;
  current: string | null;
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function formatChips(chips: number): string {
  return `${chips.toLocaleString("en-US")} chips`;
}

function formatPurchase(option: {
  amount: number;
  chips: number;
  description: string | null;
}): string {
  const purchase = `${currency.format(option.amount)} for ${formatChips(option.chips)}`;

  return option.description ? `${purchase} — ${option.description}` : purchase;
}

// Compare both configurations using the same attendance ranges so moving
// a payout threshold only reports changes for the players it affects.
function getPayoutThresholds(
  previous: TournamentSnapshot,
  current: TournamentSnapshot,
): number[] {
  const thresholds = new Set([
    ...previous.ruleset.payoutTiers.map((tier) => tier.minPlayers),
    ...current.ruleset.payoutTiers.map((tier) => tier.minPlayers),
  ]);

  return [...thresholds].sort((a, b) => a - b);
}

// Convert a snapshot into the individual settings players can review.
// Named entries make comparisons independent of option ordering.
function getHistoryFields(snapshot: TournamentSnapshot, thresholds: number[]) {
  const { ruleset } = snapshot;
  const { playerLimits, buyIn, rebuys, addOns, bonuses, payoutTiers } = ruleset;

  const fields = new Map<string, string>();

  if (snapshot.name) {
    fields.set("Tournament name", snapshot.name);
  }

  if (snapshot.description) {
    fields.set("Tournament description", snapshot.description);
  }

  fields.set("Ruleset", ruleset.name);

  if (ruleset.description) {
    fields.set("Ruleset description", ruleset.description);
  }

  fields.set("Minimum players", String(playerLimits.min));
  fields.set("Player capacity", String(playerLimits.cap));

  fields.set(
    "Waitlist capacity",
    playerLimits.waitlist === 0 ? "Disabled" : String(playerLimits.waitlist),
  );

  fields.set("Buy-in", currency.format(buyIn.amount));
  fields.set("Starting chips", formatChips(buyIn.chips));

  fields.set(
    "Rebuy limit",
    rebuys.limit === null ? "Unlimited" : String(rebuys.limit),
  );

  for (const option of rebuys.options) {
    const purchase = formatPurchase(option);

    const limit = option.countsToward.tournament
      ? "Counts toward limit"
      : "Exempt from limit";

    fields.set(`Rebuy — ${option.name}`, `${purchase} · ${limit}`);
  }

  for (const option of addOns) {
    fields.set(`Add-on — ${option.name}`, formatPurchase(option));
  }

  for (const bonus of bonuses) {
    fields.set(`Bonus — ${bonus.name}`, formatChips(bonus.chips));
  }

  const tiers = new Map(
    payoutTiers.map((tier) => [tier.minPlayers, tier.basisPoints]),
  );

  let shares: number[] | undefined;

  for (const [index, minimum] of thresholds.entries()) {
    // A tier remains in effect until this ruleset introduces another one.
    shares = tiers.get(minimum) ?? shares;

    if (!shares) continue;

    const range = formatPlayerRange(minimum, thresholds[index + 1]);

    fields.set(
      `Payouts at ${range} players`,
      shares.map(formatPercentage).join(" / "),
    );
  }

  return fields;
}

export function compareTournamentSnapshots(
  previous: TournamentSnapshot,
  current: TournamentSnapshot,
): TournamentChange[] {
  const changes: TournamentChange[] = [];

  const previousDate = new Date(previous.scheduledAt);
  const currentDate = new Date(current.scheduledAt);

  // Compare the actual instants before formatting them for display.
  if (previousDate.getTime() !== currentDate.getTime()) {
    let oldTime = formatLeagueDateTime(previousDate);
    let newTime = formatLeagueDateTime(currentDate);

    // Include PST or PDT only when the local times appear identical.
    if (oldTime === newTime) {
      oldTime = formatLeagueDateTimeWithZone(previousDate);
      newTime = formatLeagueDateTimeWithZone(currentDate);
    }

    // Older snapshots may contain changes smaller than a minute.
    const needsPrecision = oldTime === newTime;

    changes.push({
      label: "Scheduled time",
      previous: needsPrecision ? previousDate.toISOString() : oldTime,
      current: needsPrecision ? currentDate.toISOString() : newTime,
    });
  }

  const thresholds = getPayoutThresholds(previous, current);
  const before = getHistoryFields(previous, thresholds);
  const after = getHistoryFields(current, thresholds);

  // Include labels from both snapshots so additions and removals
  // are detected alongside changes to existing settings.
  const labels = new Set([...before.keys(), ...after.keys()]);

  for (const label of labels) {
    const oldValue = before.get(label) ?? null;
    const newValue = after.get(label) ?? null;

    if (oldValue === newValue) continue;

    changes.push({
      label,
      previous: oldValue,
      current: newValue,
    });
  }

  return changes;
}
