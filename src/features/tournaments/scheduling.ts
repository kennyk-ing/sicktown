import { leagueTimeZone } from "#/lib/league-time";

const leagueDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: leagueTimeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function isSameLeagueDay(first: Date, second: Date): boolean {
  return (
    leagueDateFormatter.format(first) === leagueDateFormatter.format(second)
  );
}

export function getSchedulingWarnings(
  scheduledAt: Date,
  otherScheduledDates: readonly Date[],
  now: Date,
) {
  return {
    inPast: scheduledAt < now,
    sameDay: otherScheduledDates.some((other) =>
      isSameLeagueDay(scheduledAt, other),
    ),
  };
}
