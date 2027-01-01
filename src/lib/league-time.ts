export const leagueTimeZone = "America/Los_Angeles";

const dateTimeOptions = {
  timeZone: leagueTimeZone,
  weekday: "short",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
} satisfies Intl.DateTimeFormatOptions;

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", dateTimeOptions);

// Used when two distinct times share the same local clock reading
// during the transition from daylight saving to standard time.
const zonedDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  ...dateTimeOptions,
  timeZoneName: "short",
});

export function formatLeagueDateTime(date: Date): string {
  return dateTimeFormatter.format(date);
}

export function formatLeagueDateTimeWithZone(date: Date): string {
  return zonedDateTimeFormatter.format(date);
}
