import { describe, expect, it } from "vitest";
import { canRevokeSessions, canSuspendAccount } from "./policies";

const admin = {
  id: "admin",
  role: "admin",
} as const;

describe.each([
  { name: "canSuspendAccount", policy: canSuspendAccount },
  { name: "canRevokeSessions", policy: canRevokeSessions },
])("$name", ({ policy }) => {
  it("prevents an administrator from managing themselves", () => {
    expect(policy(admin, admin.id)).toBe(false);
  });

  it("allows an administrator to manage another account", () => {
    expect(policy(admin, "another-account")).toBe(true);
  });

  it.each([
    "user",
    "scorekeeper",
    "tournamentDirector",
  ] as const)("prevents a %s from managing accounts", (role) => {
    const actor = { id: "actor", role };

    expect(policy(actor, "another-account")).toBe(false);
  });
});
