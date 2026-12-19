import { describe, expect, it } from "vitest";
import { elevatedSignInSchema } from "./schemas";

describe("elevatedSignInSchema", () => {
  const validInput = {
    email: "admin@example.test",
    password: "example password",
    reason: "Technical support",
  };

  it("accepts valid credentials and a reason", () => {
    expect(elevatedSignInSchema.parse(validInput)).toEqual(validInput);
  });

  it("preserves password whitespace", () => {
    const password = "  example password  ";

    const result = elevatedSignInSchema.parse({
      ...validInput,
      password,
    });

    expect(result.password).toBe(password);
  });

  it("trims the reason", () => {
    const result = elevatedSignInSchema.parse({
      ...validInput,
      reason: "  Technical support  ",
    });

    expect(result.reason).toBe("Technical support");
  });

  it.each([
    { email: "" },
    { email: "invalid" },
    { email: undefined },
    { password: "" },
    { password: undefined },
    { reason: "" },
    { reason: "   " },
    { reason: undefined },
    { reason: "a".repeat(501) },
    { userId: "another-user" },
    { sessionId: "another-session" },
    { leagueAdminElevated: true },
    { expiresAt: "2099-01-01T00:00:00.000Z" },
  ])("rejects invalid input: %o", (input) => {
    const result = elevatedSignInSchema.safeParse({
      ...validInput,
      ...input,
    });

    expect(result.success).toBe(false);
  });
});
