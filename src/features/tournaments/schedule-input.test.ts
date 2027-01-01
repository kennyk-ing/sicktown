import { describe, expect, it } from "vitest";
import { fromScheduleFields, toScheduleFields } from "./schedule-input";

describe("tournament schedule fields", () => {
  it("returns empty fields for an unscheduled tournament", () => {
    expect(toScheduleFields(null)).toEqual({
      date: "",
      time: "",
    });
  });

  it("displays winter schedules in Pacific standard time", () => {
    expect(toScheduleFields(new Date("2027-01-17T02:00:00Z"))).toEqual({
      date: "2027-01-16",
      time: "18:00",
    });
  });

  it("displays summer schedules in Pacific daylight time", () => {
    expect(toScheduleFields(new Date("2027-07-18T01:00:00Z"))).toEqual({
      date: "2027-07-17",
      time: "18:00",
    });
  });

  it("converts a winter start time to the correct instant", () => {
    expect(fromScheduleFields("2027-01-16", "18:00")).toEqual(
      new Date("2027-01-17T02:00:00Z"),
    );
  });

  it("converts a summer start time to the correct instant", () => {
    expect(fromScheduleFields("2027-07-17", "18:00")).toEqual(
      new Date("2027-07-18T01:00:00Z"),
    );
  });

  it("preserves midnight", () => {
    expect(fromScheduleFields("2027-01-16", "00:00")).toEqual(
      new Date("2027-01-16T08:00:00Z"),
    );
  });

  it("preserves individual minutes", () => {
    expect(fromScheduleFields("2027-01-16", "18:37")).toEqual(
      new Date("2027-01-17T02:37:00Z"),
    );
  });

  it("rejects a nonexistent time when daylight saving begins", () => {
    expect(() => fromScheduleFields("2027-03-14", "02:30")).toThrow(RangeError);
  });

  it("rejects an ambiguous time when daylight saving ends", () => {
    expect(() => fromScheduleFields("2027-11-07", "01:30")).toThrow(RangeError);
  });

  it.each([
    "2027-01-17T02:00:00Z",
    "2027-07-18T01:15:00Z",
    "2027-03-14T10:30:00Z",
    "2027-11-07T10:30:00Z",
  ])("preserves the schedule when editing %s", (value) => {
    const scheduledAt = new Date(value);
    const { date, time } = toScheduleFields(scheduledAt);

    expect(fromScheduleFields(date, time)).toEqual(scheduledAt);
  });
});
