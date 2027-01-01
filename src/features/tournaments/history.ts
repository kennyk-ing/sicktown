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

const percentage = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
});

const schedule = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  dateStyle: "medium",
  timeStyle: "short",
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

// Convert a snapshot into the individual settings players can review.
// Using named entries makes comparisons independent of option ordering.
function getHistoryFields(snapshot: TournamentSnapshot) {
  const { ruleset } = snapshot;
  const { playerLimits, buyIn, rebuys, addOns, bonuses, payoutTiers } = ruleset;

  const fields = new Map<string, string>();

  if (snapshot.name) {
    fields.set("Tournament name", snapshot.name);
  }

  if (snapshot.description) {
    fields.set("Tournament description", snapshot.description);
  }

  fields.set("Scheduled time", schedule.format(new Date(snapshot.scheduledAt)));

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

  for (const tier of payoutTiers) {
    // Preserve finishing order. Each share is stored in basis points,
    // where 10,000 represents the entire prize pool.
    const shares = tier.basisPoints
      .map((share) => percentage.format(share / 10_000))
      .join(" / ");

    fields.set(`Payouts at ${tier.minPlayers}+ players`, shares);
  }

  return fields;
}

export function compareTournamentSnapshots(
  previous: TournamentSnapshot,
  current: TournamentSnapshot,
): TournamentChange[] {
  const before = getHistoryFields(previous);
  const after = getHistoryFields(current);

  // Include labels from both snapshots so additions and removals
  // are detected alongside changes to existing settings.
  const labels = new Set([...before.keys(), ...after.keys()]);

  const changes: TournamentChange[] = [];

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
