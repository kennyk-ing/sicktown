import { describe, expect, it } from "vitest";
import { enableElevationSchema } from "./schemas";

describe("enableElevationSchema", () => {
  const validInput = {
    password: "example password",
    reason: "Technical support",
  };

  it("accepts a password and reason", () => {
    expect(enableElevationSchema.parse(validInput)).toEqual(validInput);
  });

  it("preserves password whitespace", () => {
    const password = "  example password  ";

    const result = enableElevationSchema.parse({
      ...validInput,
      password,
    });

    expect(result.password).toBe(password);
  });

  it("trims the reason", () => {
    const result = enableElevationSchema.parse({
      ...validInput,
      reason: "  Technical support  ",
    });

    expect(result.reason).toBe("Technical support");
  });

  it.each([
    { password: "" },
    { password: undefined },
    { reason: "" },
    { reason: "   " },
    { reason: undefined },
    { reason: "a".repeat(501) },
    { userId: "another-user" },
    { sessionId: "another-session" },
  ])("rejects invalid input: %o", (input) => {
    const result = enableElevationSchema.safeParse({
      ...validInput,
      ...input,
    });

    expect(result.success).toBe(false);
  });
});
