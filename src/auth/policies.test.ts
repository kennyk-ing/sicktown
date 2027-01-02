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

  it.each([
    "user",
    "scorekeeper",
    "tournamentDirector",
  ] as const)("prevents a %s from revoking sessions", (role) => {
    const actor = { id: "actor", role };

    expect(canRevokeSessions(actor, "another-account")).toBe(false);
  });
});
