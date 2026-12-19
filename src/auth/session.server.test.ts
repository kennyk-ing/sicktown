import { describe, expect, it, vi } from "vitest";
import { getCurrentSession } from "./session.server";

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(),
}));

vi.mock("./auth.server", () => ({
  auth: {
    api: { getSession },
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeaders: () => new Headers(),
}));

describe("getCurrentSession", () => {
  it("rejects missing sessions", async () => {
    getSession.mockResolvedValueOnce(null);

    expect(await getCurrentSession()).toEqual({
      status: "unauthenticated",
    });
  });

  it("rejects suspended accounts", async () => {
    getSession.mockResolvedValueOnce({
      user: { role: "admin", banned: true },
      session: { id: "session-id" },
    });

    expect(await getCurrentSession()).toEqual({
      status: "forbidden",
    });
  });

  it.each([
    null,
    "",
    "unknown",
    "admin,admin",
    "scorekeeper,tournamentDirector",
  ])("rejects invalid roles: %s", async (role) => {
    getSession.mockResolvedValueOnce({
      user: { role, banned: false },
      session: { id: "session-id" },
    });

    expect(await getCurrentSession()).toEqual({
      status: "forbidden",
    });
  });

  it("preserves assigned roles without elevation", async () => {
    const user = {
      id: "user-id",
      role: "admin,tournamentDirector",
      banned: false,
    };

    const session = {
      id: "session-id",
      leagueAdminElevatedUntil: null,
    };

    const assignedRoles = {
      siteAdmin: true,
      leagueRole: "tournamentDirector",
    };

    getSession.mockResolvedValueOnce({ user, session });

    expect(await getCurrentSession()).toEqual({
      status: "authenticated",
      user,
      session,
      assignedRoles,
      roles: assignedRoles,
      leagueAdminElevated: false,
    });
  });

  it("elevates a site admin without changing assigned roles", async () => {
    const user = {
      id: "user-id",
      role: "admin,tournamentDirector",
      banned: false,
    };

    const session = {
      id: "session-id",
      leagueAdminElevatedUntil: new Date(Date.now() + 60_000),
    };

    getSession.mockResolvedValueOnce({ user, session });

    expect(await getCurrentSession()).toEqual({
      status: "authenticated",
      user,
      session,
      assignedRoles: {
        siteAdmin: true,
        leagueRole: "tournamentDirector",
      },
      roles: {
        siteAdmin: true,
        leagueRole: "leagueAdmin",
      },
      leagueAdminElevated: true,
    });
  });

  it("ignores elevation without site administrator status", async () => {
    const user = {
      id: "user-id",
      role: "scorekeeper",
      banned: false,
    };

    const session = {
      id: "session-id",
      leagueAdminElevatedUntil: new Date(Date.now() + 60_000),
    };

    const assignedRoles = {
      siteAdmin: false,
      leagueRole: "scorekeeper",
    };

    getSession.mockResolvedValueOnce({ user, session });

    expect(await getCurrentSession()).toEqual({
      status: "authenticated",
      user,
      session,
      assignedRoles,
      roles: assignedRoles,
      leagueAdminElevated: false,
    });
  });

  it("restores assigned roles when elevation expires", async () => {
    const user = {
      id: "user-id",
      role: "admin,tournamentDirector",
      banned: false,
    };

    const session = {
      id: "session-id",
      leagueAdminElevatedUntil: new Date(Date.now() - 60_000),
    };

    const assignedRoles = {
      siteAdmin: true,
      leagueRole: "tournamentDirector",
    };

    getSession.mockResolvedValueOnce({ user, session });

    expect(await getCurrentSession()).toEqual({
      status: "authenticated",
      user,
      session,
      assignedRoles,
      roles: assignedRoles,
      leagueAdminElevated: false,
    });
  });
});
