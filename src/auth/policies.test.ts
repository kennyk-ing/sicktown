import { describe, expect, it } from "vitest";
import { canRevokeSessions } from "./policies";

const admin = {
  id: "admin",
  role: "admin",
} as const;

describe("canRevokeSessions", () => {
  it("prevents an administrator from revoking their own sessions", () => {
    expect(canRevokeSessions(admin, admin.id)).toBe(false);
  });

  it("allows an administrator to revoke another user's sessions", () => {
    expect(canRevokeSessions(admin, "another-account")).toBe(true);
  });

  it("prevents a regular user from revoking sessions", () => {
    const actor = { id: "actor", role: "user" } as const;

    expect(canRevokeSessions(actor, "another-account")).toBe(false);
  });
});
