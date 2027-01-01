import { describe, expect, it } from "vitest";
import {
  createTournamentFormSchema,
  type TournamentFormValues,
  toTournamentFormValues,
  tournamentFormSchema,
} from "./form-config";

const rulesetId = "01940000-0000-7000-8000-000000000001";

const emptyForm: TournamentFormValues = {
  name: "",
  description: "",
  date: "",
  time: "",
  rulesetId: "",
};

const completeForm: TournamentFormValues = {
  name: "Winter Classic",
  description: "Doors open at 5 PM.",
  date: "2027-01-16",
  time: "18:00",
  rulesetId,
};

describe("tournament form submission", () => {
  it("allows a completely empty draft", () => {
    expect(tournamentFormSchema.parse(emptyForm)).toEqual({
      name: null,
      description: null,
      scheduledAt: null,
      rulesetId: null,
    });
  });

  it("converts a complete form into tournament input", () => {
    expect(tournamentFormSchema.parse(completeForm)).toEqual({
      name: "Winter Classic",
      description: "Doors open at 5 PM.",
      scheduledAt: new Date("2027-01-17T02:00:00Z"),
      rulesetId,
    });
  });

  it("trims the tournament name and description", () => {
    expect(
      tournamentFormSchema.parse({
        ...emptyForm,
        name: "  Winter Classic  ",
        description: "  Bring snacks.  ",
      }),
    ).toMatchObject({
      name: "Winter Classic",
      description: "Bring snacks.",
    });
  });

  it("converts whitespace-only text to null", () => {
    expect(
      tournamentFormSchema.parse({
        ...emptyForm,
        name: "   ",
        description: "   ",
      }),
    ).toMatchObject({
      name: null,
      description: null,
    });
  });

  it("rejects a name longer than 100 characters", () => {
    const result = tournamentFormSchema.safeParse({
      ...emptyForm,
      name: "a".repeat(101),
    });

    expect(result.success).toBe(false);
  });

  it("allows a schedule without an assigned ruleset", () => {
    expect(
      tournamentFormSchema.parse({
        ...emptyForm,
        date: "2027-01-16",
        time: "18:00",
      }),
    ).toMatchObject({
      scheduledAt: new Date("2027-01-17T02:00:00Z"),
      rulesetId: null,
    });
  });

  it("allows an assigned ruleset without a schedule", () => {
    expect(
      tournamentFormSchema.parse({
        ...emptyForm,
        rulesetId,
      }),
    ).toMatchObject({
      rulesetId,
      scheduledAt: null,
    });
  });

  it("rejects an invalid ruleset ID", () => {
    expect(
      tournamentFormSchema.safeParse({
        ...emptyForm,
        rulesetId: "invalid",
      }).success,
    ).toBe(false);
  });

  it("reports a missing time on the time field", () => {
    const result = tournamentFormSchema.safeParse({
      ...emptyForm,
      date: "2027-01-16",
    });

    expect(result.error?.issues).toMatchObject([{ path: ["time"] }]);
  });

  it("reports a missing date on the date field", () => {
    const result = tournamentFormSchema.safeParse({
      ...emptyForm,
      time: "18:00",
    });

    expect(result.error?.issues).toMatchObject([{ path: ["date"] }]);
  });

  it.each([
    ["2027-02-30", "18:00"],
    ["2027-01-16", "25:00"],
    ["2027-01-16", "18:00:30"],
    ["invalid", "18:00"],
  ])("rejects invalid schedule input %s %s", (date, time) => {
    expect(
      tournamentFormSchema.safeParse({
        ...emptyForm,
        date,
        time,
      }).success,
    ).toBe(false);
  });

  it.each([
    ["2027-03-14", "02:30"],
    ["2027-11-07", "01:30"],
  ])("reports an invalid daylight saving time of %s %s", (date, time) => {
    const result = tournamentFormSchema.safeParse({
      ...emptyForm,
      date,
      time,
    });

    expect(result.error?.issues).toMatchObject([{ path: ["time"] }]);
  });
});

describe("tournament form editing", () => {
  it("converts an empty draft to empty form fields", () => {
    expect(
      toTournamentFormValues({
        name: null,
        description: null,
        scheduledAt: null,
        rulesetId: null,
      }),
    ).toEqual(emptyForm);
  });

  it("converts an existing tournament to editable form values", () => {
    expect(
      toTournamentFormValues({
        name: "Winter Classic",
        description: "Doors open at 5 PM.",
        scheduledAt: new Date("2027-01-17T02:00:00Z"),
        rulesetId,
      }),
    ).toEqual(completeForm);
  });

  it("allows an existing schedule to be cleared", () => {
    const schema = createTournamentFormSchema(new Date("2027-01-17T02:00:00Z"));

    expect(
      schema.parse({
        ...completeForm,
        date: "",
        time: "",
      }).scheduledAt,
    ).toBeNull();
  });

  it("allows an existing schedule to be changed", () => {
    const schema = createTournamentFormSchema(new Date("2027-01-17T02:00:00Z"));

    expect(
      schema.parse({
        ...completeForm,
        time: "19:00",
      }).scheduledAt,
    ).toEqual(new Date("2027-01-17T03:00:00Z"));
  });

  it.each([
    "2027-11-07T08:30:00Z",
    "2027-11-07T09:30:00Z",
  ])("preserves an existing repeated-hour schedule of %s", (value) => {
    const original = new Date(value);
    const schema = createTournamentFormSchema(original);

    const fields = toTournamentFormValues({
      name: "Original name",
      description: null,
      scheduledAt: original,
      rulesetId,
    });

    const result = schema.parse({
      ...fields,
      name: "Updated name",
    });

    expect(result.name).toBe("Updated name");
    expect(result.scheduledAt).toEqual(original);
  });
});

describe("published tournament form validation", () => {
  const schema = createTournamentFormSchema(
    new Date("2027-01-17T02:00:00Z"),
    true,
  );

  it("accepts a complete published configuration", () => {
    expect(schema.safeParse(completeForm).success).toBe(true);
  });

  it("requires a date, start time and ruleset", () => {
    const result = schema.safeParse(emptyForm);

    expect(result.error?.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: ["date"] }),
        expect.objectContaining({ path: ["time"] }),
        expect.objectContaining({ path: ["rulesetId"] }),
      ]),
    );
  });

  it("allows an unnamed published tournament", () => {
    const result = schema.parse({
      ...completeForm,
      name: "",
      description: "",
    });

    expect(result.name).toBeNull();
    expect(result.description).toBeNull();
  });

  it("prevents clearing the published schedule", () => {
    const result = schema.safeParse({
      ...completeForm,
      date: "",
      time: "",
    });

    expect(result.error?.issues).toHaveLength(2);
  });

  it("prevents removing the assigned ruleset", () => {
    const result = schema.safeParse({
      ...completeForm,
      rulesetId: "",
    });

    expect(result.error?.issues).toMatchObject([{ path: ["rulesetId"] }]);
  });

  it("allows an administrator to replace the assigned ruleset", () => {
    const replacementId = "01940000-0000-7000-8000-000000000002";

    const result = schema.parse({
      ...completeForm,
      rulesetId: replacementId,
    });

    expect(result.rulesetId).toBe(replacementId);
  });
});
