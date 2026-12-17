import { describe, expect, it } from "vitest";
import {
  leagueRoleSchema,
  parseRoles,
  roleSchema,
  rolesSchema,
  toBetterAuthRoles,
} from "./roles";

describe("roleSchema", () => {
  it.each([
    "user",
    "admin",
    "leagueAdmin",
    "tournamentDirector",
    "scorekeeper",
  ])("accepts the %s role", (role) => {
    expect(roleSchema.parse(role)).toBe(role);
  });

  it.each([
    "unknown",
    "",
    "Admin",
    "user,admin",
    null,
    undefined,
  ])("rejects %s", (role) => {
    expect(roleSchema.safeParse(role).success).toBe(false);
  });
});

describe("leagueRoleSchema", () => {
  it.each([
    "leagueAdmin",
    "tournamentDirector",
    "scorekeeper",
  ])("accepts the %s role", (role) => {
    expect(leagueRoleSchema.parse(role)).toBe(role);
  });

  it.each(["user", "admin"])("rejects the %s role", (role) => {
    expect(leagueRoleSchema.safeParse(role).success).toBe(false);
  });
});

describe("rolesSchema", () => {
  it.each([
    { siteAdmin: false, leagueRole: null },
    { siteAdmin: true, leagueRole: null },
    { siteAdmin: false, leagueRole: "leagueAdmin" },
    { siteAdmin: true, leagueRole: "leagueAdmin" },
    { siteAdmin: false, leagueRole: "tournamentDirector" },
    { siteAdmin: true, leagueRole: "tournamentDirector" },
    { siteAdmin: false, leagueRole: "scorekeeper" },
    { siteAdmin: true, leagueRole: "scorekeeper" },
  ])("accepts $siteAdmin and $leagueRole", (roles) => {
    expect(rolesSchema.parse(roles)).toEqual(roles);
  });

  it.each([
    { siteAdmin: false, leagueRole: "user" },
    { siteAdmin: false, leagueRole: "admin" },
    { siteAdmin: false, leagueRole: "unknown" },
    { siteAdmin: "true", leagueRole: null },
    { siteAdmin: false },
    { leagueRole: null },
    {},
  ])("rejects invalid roles %o", (roles) => {
    expect(rolesSchema.safeParse(roles).success).toBe(false);
  });
});

describe("parseRoles", () => {
  it.each([
    ["user", false, null],
    ["admin", true, null],
    ["leagueAdmin", false, "leagueAdmin"],
    ["tournamentDirector", false, "tournamentDirector"],
    ["scorekeeper", false, "scorekeeper"],
    ["admin,leagueAdmin", true, "leagueAdmin"],
    ["leagueAdmin,admin", true, "leagueAdmin"],
    ["admin,tournamentDirector", true, "tournamentDirector"],
    ["admin,scorekeeper", true, "scorekeeper"],
  ] as const)("parses %s", (value, siteAdmin, leagueRole) => {
    expect(parseRoles(value)).toEqual({ siteAdmin, leagueRole });
  });

  it.each([
    null,
    undefined,
    "",
    "unknown",
    "admin,unknown",
    "admin,admin",
    "user,admin",
    "admin,user",
    "user,leagueAdmin",
    "leagueAdmin,leagueAdmin",
    "leagueAdmin,scorekeeper",
    "admin,leagueAdmin,scorekeeper",
    "admin,",
    ",admin",
    "admin, scorekeeper",
  ])("rejects %s", (value) => {
    expect(parseRoles(value)).toBeNull();
  });
});

describe("toBetterAuthRoles", () => {
  it.each([
    [false, null, ["user"]],
    [true, null, ["admin"]],
    [false, "leagueAdmin", ["leagueAdmin"]],
    [true, "leagueAdmin", ["admin", "leagueAdmin"]],
    [false, "tournamentDirector", ["tournamentDirector"]],
    [true, "tournamentDirector", ["admin", "tournamentDirector"]],
    [false, "scorekeeper", ["scorekeeper"]],
    [true, "scorekeeper", ["admin", "scorekeeper"]],
  ] as const)("converts siteAdmin=%s and leagueRole=%s", (siteAdmin, leagueRole, expected) => {
    expect(toBetterAuthRoles({ siteAdmin, leagueRole })).toEqual(expected);
  });
});
