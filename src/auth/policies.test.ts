import { describe, expect, it } from "vitest";
import { canSuspendAccount } from "./policies";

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

describe("canSuspendAccount", () => {
  it.each([
    siteAdmin,
    leagueAdmin,
  ])("prevents $id from suspending themselves", (actor) => {
    expect(canSuspendAccount(actor, actor)).toBe(false);
  });

  it.each([
    user,
    scorekeeper,
    director,
  ])("prevents $id from suspending accounts", (actor) => {
    const target = { ...user, id: "another-user" };

    expect(canSuspendAccount(actor, target)).toBe(false);
  });

  it.each([
    user,
    scorekeeper,
    director,
  ])("allows a site admin to suspend a $id", (target) => {
    expect(canSuspendAccount(siteAdmin, target)).toBe(true);
  });

  it.each([
    user,
    scorekeeper,
    director,
  ])("allows a league admin to suspend a $id", (target) => {
    expect(canSuspendAccount(leagueAdmin, target)).toBe(true);
  });

  it("allows a site admin to suspend another site admin", () => {
    const target = { ...siteAdmin, id: "another-site-admin" };

    expect(canSuspendAccount(siteAdmin, target)).toBe(true);
  });

  it("allows a site admin to suspend a league admin", () => {
    expect(canSuspendAccount(siteAdmin, leagueAdmin)).toBe(true);
  });

  it("prevents a league admin from suspending a site admin", () => {
    expect(canSuspendAccount(leagueAdmin, siteAdmin)).toBe(false);
  });

  it("prevents a league admin from suspending another league admin", () => {
    const target = { ...leagueAdmin, id: "another-league-admin" };

    expect(canSuspendAccount(leagueAdmin, target)).toBe(false);
  });

  it("protects site admins who also hold a league role", () => {
    const target = {
      id: "combined-admin",
      roles: { siteAdmin: true, leagueRole: "scorekeeper" },
    } as const;

    expect(canSuspendAccount(leagueAdmin, target)).toBe(false);
  });
});
