import { describe, expect, it } from "vitest";
import { canRevokeSessions, canSuspendAccount } from "./policies";

const siteAdmin = {
  id: "site-admin",
  roles: { siteAdmin: true, leagueRole: null },
} as const;

const leagueAdmin = {
  id: "league-admin",
  roles: { siteAdmin: false, leagueRole: "leagueAdmin" },
} as const;

const director = {
  id: "director",
  roles: { siteAdmin: false, leagueRole: "tournamentDirector" },
} as const;

const scorekeeper = {
  id: "scorekeeper",
  roles: { siteAdmin: false, leagueRole: "scorekeeper" },
} as const;

const user = {
  id: "user",
  roles: { siteAdmin: false, leagueRole: null },
} as const;

describe.each([
  { name: "canSuspendAccount", policy: canSuspendAccount },
  { name: "canRevokeSessions", policy: canRevokeSessions },
])("$name", ({ policy }) => {
  it.each([
    siteAdmin,
    leagueAdmin,
  ])("prevents $id from managing themselves", (actor) => {
    expect(policy(actor, actor)).toBe(false);
  });

  it.each([
    user,
    scorekeeper,
    director,
  ])("prevents $id from managing accounts", (actor) => {
    const target = { ...user, id: "another-user" };

    expect(policy(actor, target)).toBe(false);
  });

  it.each([
    user,
    scorekeeper,
    director,
  ])("allows a site admin to manage a $id", (target) => {
    expect(policy(siteAdmin, target)).toBe(true);
  });

  it.each([
    user,
    scorekeeper,
    director,
  ])("allows a league admin to manage a $id", (target) => {
    expect(policy(leagueAdmin, target)).toBe(true);
  });

  it("allows a site admin to manage another site admin", () => {
    const target = { ...siteAdmin, id: "another-site-admin" };

    expect(policy(siteAdmin, target)).toBe(true);
  });

  it("allows a site admin to manage a league admin", () => {
    expect(policy(siteAdmin, leagueAdmin)).toBe(true);
  });

  it("prevents a league admin from managing a site admin", () => {
    expect(policy(leagueAdmin, siteAdmin)).toBe(false);
  });

  it("prevents a league admin from managing another league admin", () => {
    const target = { ...leagueAdmin, id: "another-league-admin" };

    expect(policy(leagueAdmin, target)).toBe(false);
  });

  it("protects site admins who also hold a league role", () => {
    const target = {
      id: "combined-admin",
      roles: { siteAdmin: true, leagueRole: "scorekeeper" },
    } as const;

    expect(policy(leagueAdmin, target)).toBe(false);
  });
});
