import { describe, expect, it } from "vitest";
import { getTournamentName } from "./presentation";

describe("tournament display names", () => {
  it("prefers an explicitly assigned name", () => {
    expect(
      getTournamentName({
        name: "Winter Classic",
        scheduledAt: new Date("2027-01-17T02:00:00Z"),
      }),
    ).toBe("Winter Classic");
  });

  it("uses the scheduled date in league time for an unnamed tournament", () => {
    const name = getTournamentName({
      name: null,
      scheduledAt: new Date("2027-01-17T02:00:00Z"),
    });

    expect(name).toContain("Jan 16, 2027");
    expect(name).toContain("6:00");
    expect(name).toContain("PM");
  });

  it("provides a fallback for an unnamed and unscheduled draft", () => {
    expect(
      getTournamentName({
        name: null,
        scheduledAt: null,
      }),
    ).toBe("Unnamed tournament");
  });

  it("preserves a draft's name before a date is selected", () => {
    expect(
      getTournamentName({
        name: "Spring Invitational",
        scheduledAt: null,
      }),
    ).toBe("Spring Invitational");
  });
});
