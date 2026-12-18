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

  it("returns an authenticated session with parsed roles", async () => {
    const user = {
      id: "user-id",
      role: "admin,tournamentDirector",
      banned: false,
    };

    const session = { id: "session-id" };

    getSession.mockResolvedValueOnce({ user, session });

    expect(await getCurrentSession()).toEqual({
      status: "authenticated",
      user,
      session,
      roles: {
        siteAdmin: true,
        leagueRole: "tournamentDirector",
      },
    });
  });
});
