import { describe, expect, it } from "vitest";
import {
  changePlayerAccountRoleSchema,
  createPlayerSchema,
  setPlayerAccountSuspendedSchema,
  setPlayerBannedSchema,
  updatePlayerSchema,
} from "./schemas";

describe("setPlayerBannedSchema", () => {
  const input = {
    playerId: "01900000-0000-7000-8000-000000000001",
    banned: true,
    reason: "  League decision  ",
  };

  it.each([
    true,
    false,
  ])("requires a trimmed reason for banned=%s", (banned) => {
    const data = { ...input, banned };
    expect(setPlayerBannedSchema.parse(data).reason).toBe("League decision");
    expect(
      setPlayerBannedSchema.safeParse({ ...data, reason: " " }).success,
    ).toBe(false);
    expect(
      setPlayerBannedSchema.safeParse({ ...data, reason: undefined }).success,
    ).toBe(false);
  });

  it.each([
    { playerId: "invalid" },
    { banned: "false" },
    { actorId: "other" },
  ])("rejects invalid fields %o", (fields) => {
    expect(
      setPlayerBannedSchema.safeParse({ ...input, ...fields }).success,
    ).toBe(false);
  });
});

describe("createPlayerSchema", () => {
  it("accepts valid player names", () => {
    const result = createPlayerSchema.safeParse({
      firstName: "John",
      lastName: "Smith",
    });

    expect(result.success).toBe(true);
  });

  it("trims surrounding whitespace", () => {
    const result = createPlayerSchema.parse({
      firstName: "  John ",
      lastName: " Smith  ",
    });

    expect(result).toEqual({
      firstName: "John",
      lastName: "Smith",
    });
  });

  it.each(["", " ", "   "])("rejects a blank first name (%j)", (firstName) => {
    const result = createPlayerSchema.safeParse({
      firstName,
      lastName: "Smith",
    });

    expect(result.success).toBe(false);
  });

  it.each(["", " ", "   "])("rejects a blank last name (%j)", (lastName) => {
    const result = createPlayerSchema.safeParse({
      firstName: "John",
      lastName,
    });

    expect(result.success).toBe(false);
  });

  it("strips fields that cannot be set during creation", () => {
    const result = createPlayerSchema.parse({
      firstName: "John",
      lastName: "Smith",
      isActive: false,
      email: "john@example.test",
      userId: "unauthorized-user-id",
    });

    expect(result).toEqual({
      firstName: "John",
      lastName: "Smith",
    });
  });
});

describe("updatePlayerSchema", () => {
  const validInput = {
    id: "01900000-0000-7000-8000-000000000001",
    firstName: "John",
    lastName: "Smith",
    isActive: true,
  };

  it("accepts a valid player update", () => {
    expect(updatePlayerSchema.parse(validInput)).toEqual(validInput);
  });

  it("accepts deactivation", () => {
    const result = updatePlayerSchema.parse({
      ...validInput,
      isActive: false,
    });

    expect(result.isActive).toBe(false);
  });

  it("rejects an invalid player ID", () => {
    const result = updatePlayerSchema.safeParse({
      ...validInput,
      id: "invalid",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a non-boolean active status", () => {
    const result = updatePlayerSchema.safeParse({
      ...validInput,
      isActive: "true",
    });

    expect(result.success).toBe(false);
  });
});

describe("setPlayerAccountSuspendedSchema", () => {
  const playerId = "01900000-0000-7000-8000-000000000001";

  it("accepts suspension with a reason", () => {
    const input = {
      playerId,
      suspended: true,
      reason: "Compromised account",
    };

    expect(setPlayerAccountSuspendedSchema.parse(input)).toEqual(input);
  });

  it("rejects suspension without a reason", () => {
    const result = setPlayerAccountSuspendedSchema.safeParse({
      playerId,
      suspended: true,
    });

    expect(result.success).toBe(false);
  });

  it("accepts reinstatement without a reason", () => {
    const input = {
      playerId,
      suspended: false,
    };

    expect(setPlayerAccountSuspendedSchema.parse(input)).toEqual(input);
  });
});

describe("changePlayerAccountRoleSchema", () => {
  const input = {
    playerId: "01900000-0000-7000-8000-000000000001",
    expectedRole: "scorekeeper",
    newRole: "tournamentDirector",
  };

  it("accepts a role change", () => {
    expect(changePlayerAccountRoleSchema.parse(input)).toEqual(input);
  });

  it("rejects an unchanged role", () => {
    const result = changePlayerAccountRoleSchema.safeParse({
      ...input,
      newRole: input.expectedRole,
    });

    expect(result.success).toBe(false);
  });

  it("requires the expected role", () => {
    const result = changePlayerAccountRoleSchema.safeParse({
      playerId: input.playerId,
      newRole: input.newRole,
    });

    expect(result.success).toBe(false);
  });

  it("rejects multiple role assignments", () => {
    const result = changePlayerAccountRoleSchema.safeParse({
      ...input,
      newRole: ["admin", "scorekeeper"],
    });

    expect(result.success).toBe(false);
  });
});
