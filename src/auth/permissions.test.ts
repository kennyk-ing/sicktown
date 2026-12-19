import { describe, expect, it } from "vitest";
import { hasPermission, roles } from "./permissions";
import { roleSchema } from "./roles";

describe("role permissions", () => {
  it.each([
    ["user", false, false, false],
    ["scorekeeper", false, false, false],
    ["tournamentDirector", true, false, false],
    ["leagueAdmin", true, true, true],
    ["admin", true, true, true],
  ] as const)("checks permissions for %s", (role, createPlayer, updatePlayer, manageAccounts) => {
    const { authorize } = roles[role];

    expect(authorize({ player: ["create"] }).success).toBe(createPlayer);
    expect(authorize({ player: ["update"] }).success).toBe(updatePlayer);
    expect(authorize({ account: ["view"] }).success).toBe(manageAccounts);
    expect(authorize({ user: ["ban"] }).success).toBe(manageAccounts);
    expect(authorize({ session: ["revoke"] }).success).toBe(manageAccounts);
  });

  it.each(roleSchema.options)("checks elevation permission for %s", (role) => {
    const { authorize } = roles[role];

    expect(authorize({ elevation: ["toggle"] }).success).toBe(role === "admin");
  });
});

describe("restricted permissions", () => {
  it.each(
    roleSchema.options,
  )("restricts administrative permissions for %s", (role) => {
    const { authorize } = roles[role];

    expect(authorize({ user: ["set-role"] }).success).toBe(false);
    expect(authorize({ user: ["delete"] }).success).toBe(false);
    expect(authorize({ user: ["impersonate"] }).success).toBe(false);
    expect(authorize({ user: ["set-password"] }).success).toBe(false);
    expect(authorize({ user: ["set-email"] }).success).toBe(false);
    expect(authorize({ user: ["update"] }).success).toBe(false);
    expect(authorize({ user: ["list"] }).success).toBe(false);
    expect(authorize({ user: ["get"] }).success).toBe(false);
    expect(authorize({ session: ["list"] }).success).toBe(false);
    expect(authorize({ session: ["delete"] }).success).toBe(false);
    expect(authorize({ user: ["impersonate-admins"] }).success).toBe(false);
    expect(authorize({ user: ["set-phone"] }).success).toBe(false);
    expect(authorize({ user: ["create"] }).success).toBe(false);
  });
});

describe("hasPermission", () => {
  it("denies ordinary users administrative permissions", () => {
    const roles = { siteAdmin: false, leagueRole: null };

    expect(hasPermission(roles, { player: ["create"] })).toBe(false);
  });

  it("grants site admin permissions", () => {
    const roles = { siteAdmin: true, leagueRole: null };

    expect(hasPermission(roles, { user: ["ban"] })).toBe(true);
  });

  it("grants league role permissions", () => {
    const roles = {
      siteAdmin: false,
      leagueRole: "tournamentDirector",
    } as const;

    expect(hasPermission(roles, { player: ["create"] })).toBe(true);
    expect(hasPermission(roles, { player: ["update"] })).toBe(false);
  });

  it("preserves site admin permissions alongside a league role", () => {
    const roles = {
      siteAdmin: true,
      leagueRole: "tournamentDirector",
    } as const;

    expect(hasPermission(roles, { user: ["ban"] })).toBe(true);
    expect(hasPermission(roles, { player: ["create"] })).toBe(true);
    expect(hasPermission(roles, { player: ["update"] })).toBe(true);
    expect(hasPermission(roles, { user: ["delete"] })).toBe(false);
  });

  it("preserves elevation permission while elevated", () => {
    // An elevated site admin has both site admin and league admin roles.
    // They must retain permission to disable their own elevation.
    const roles = {
      siteAdmin: true,
      leagueRole: "leagueAdmin",
    } as const;

    expect(hasPermission(roles, { elevation: ["toggle"] })).toBe(true);
  });
});
