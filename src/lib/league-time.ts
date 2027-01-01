export const leagueTimeZone = "America/Los_Angeles";

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: leagueTimeZone,
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  // Distinguish the two occurrences of the same hour when daylight saving ends.
  timeZoneName: "shortOffset",
});

export function formatLeagueDateTime(date: Date): string {
  return dateTimeFormatter.format(date);
}
