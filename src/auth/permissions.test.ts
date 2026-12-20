import { describe, expect, it } from "vitest";
import { hasPermission } from "./permissions";
import { roleSchema } from "./roles";

describe("role permissions", () => {
  it.each([
    ["user", false, false, false, false],
    ["scorekeeper", false, false, false, false],
    ["tournamentDirector", true, false, false, false],
    ["admin", true, true, true, true],
  ] as const)("checks permissions for %s", (role, createPlayer, updatePlayer, manageAccounts, manageRulesets) => {
    expect(hasPermission(role, { player: ["create"] })).toBe(createPlayer);
    expect(hasPermission(role, { player: ["update"] })).toBe(updatePlayer);
    expect(hasPermission(role, { account: ["view"] })).toBe(manageAccounts);
    expect(hasPermission(role, { user: ["ban"] })).toBe(manageAccounts);
    expect(hasPermission(role, { user: ["set-role"] })).toBe(manageAccounts);
    expect(hasPermission(role, { session: ["revoke"] })).toBe(manageAccounts);
    expect(hasPermission(role, { ruleset: ["manage"] })).toBe(manageRulesets);
  });
});

describe("restricted permissions", () => {
  it.each(
    roleSchema.options,
  )("restricts administrative permissions for %s", (role) => {
    expect(hasPermission(role, { user: ["delete"] })).toBe(false);
    expect(hasPermission(role, { user: ["impersonate"] })).toBe(false);
    expect(hasPermission(role, { user: ["set-password"] })).toBe(false);
    expect(hasPermission(role, { user: ["set-email"] })).toBe(false);
    expect(hasPermission(role, { user: ["update"] })).toBe(false);
    expect(hasPermission(role, { user: ["list"] })).toBe(false);
    expect(hasPermission(role, { user: ["get"] })).toBe(false);
    expect(hasPermission(role, { session: ["list"] })).toBe(false);
    expect(hasPermission(role, { session: ["delete"] })).toBe(false);
    expect(hasPermission(role, { user: ["impersonate-admins"] })).toBe(false);
    expect(hasPermission(role, { user: ["set-phone"] })).toBe(false);
    expect(hasPermission(role, { user: ["create"] })).toBe(false);
  });
});
