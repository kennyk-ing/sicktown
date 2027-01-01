import { Temporal } from "@js-temporal/polyfill";
import { leagueTimeZone } from "#/lib/league-time";

// Native date and time inputs use separate strings without a timezone.
export function toScheduleFields(scheduledAt: Date | null) {
  if (scheduledAt === null) {
    return { date: "", time: "" };
  }

  // Always display the league's local time, even when an administrator
  // is editing a tournament from another timezone.
  const local = Temporal.Instant.fromEpochMilliseconds(
    scheduledAt.getTime(),
  ).toZonedDateTimeISO(leagueTimeZone);

  return {
    date: local.toPlainDate().toString(),
    time: local.toPlainTime().toString({ smallestUnit: "minute" }),
  };
}

export function fromScheduleFields(date: string, time: string): Date {
  const local = Temporal.PlainDateTime.from(`${date}T${time}`);

  // Reject skipped or repeated hours during daylight saving transitions
  // instead of silently selecting a different time.
  const zoned = local.toZonedDateTime(leagueTimeZone, {
    disambiguation: "reject",
  });

  return new Date(zoned.epochMilliseconds);
}
