import { describe, expect, it } from "vitest";
import { createPlayerSchema, updatePlayerSchema } from "./schemas";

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
    });

    expect(result).toEqual({
      firstName: "John",
      lastName: "Smith",
    });
  });

  it("accepts an omitted email address", () => {
    const result = createPlayerSchema.parse({
      firstName: "John",
      lastName: "Smith",
    });

    expect(result.email).toBeUndefined();
  });

  it("accepts a blank email address", () => {
    const result = createPlayerSchema.parse({
      firstName: "John",
      lastName: "Smith",
      email: "   ",
    });

    expect(result.email).toBe("");
  });

  it("normalizes an email address", () => {
    const result = createPlayerSchema.parse({
      firstName: "John",
      lastName: "Smith",
      email: "  John@Example.test  ",
    });

    expect(result.email).toBe("john@example.test");
  });

  it("rejects an invalid email address", () => {
    const result = createPlayerSchema.safeParse({
      firstName: "John",
      lastName: "Smith",
      email: "invalid-email",
    });

    expect(result.success).toBe(false);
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
