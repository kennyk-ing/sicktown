import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { session, user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { auditLogs } from "#/db/schema";
import { enableElevation } from "./elevation.server";

async function createUser(role: string, banned = false) {
  const id = randomUUID();

  await db.insert(user).values({
    id,
    name: "Test User",
    email: `${id}@example.test`,
    role,
    banned,
  });

  return id;
}

async function createSession(userId: string) {
  const id = randomUUID();

  await db.insert(session).values({
    id,
    userId,
    token: randomUUID(),
    expiresAt: new Date(Date.now() + 86_400_000),
  });

  return id;
}

describe("enableElevation", () => {
  const reason = "Technical support";

  it("grants three hours of elevation and records the expiration", async () => {
    const userId = await createUser("admin,tournamentDirector");
    const sessionId = await createSession(userId);

    // Bound the expected expiration using timestamps taken on either
    // side of the operation so database execution time doesn't matter.
    const threeHours = 3 * 60 * 60 * 1000;
    const earliest = Date.now() + threeHours;

    const result = await enableElevation({ userId, sessionId, reason });

    const latest = Date.now() + threeHours;

    expect(result.status).toBe("enabled");

    if (result.status !== "enabled") {
      throw new Error("Expected elevation to succeed");
    }

    expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(earliest);
    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(latest);

    const [storedSession] = await db
      .select()
      .from(session)
      .where(eq(session.id, sessionId));

    expect(storedSession.leagueAdminElevated).toBe(true);
    expect(storedSession.expiresAt).toEqual(result.expiresAt);

    // Temporary elevation must preserve permanent role assignments.
    const [account] = await db.select().from(user).where(eq(user.id, userId));

    expect(account.role).toBe("admin,tournamentDirector");

    const entries = await db.select().from(auditLogs);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorId: userId,
      targetId: userId,
      action: "elevationEnabled",
      elevated: false,
      reason,
      newValue: {
        expiresAt: result.expiresAt.toISOString(),
      },
    });
  });

  it("leaves other sessions belonging to the same user unchanged", async () => {
    const userId = await createUser("admin");
    const desktop = await createSession(userId);
    const phone = await createSession(userId);

    const result = await enableElevation({
      userId,
      sessionId: desktop,
      reason,
    });

    expect(result.status).toBe("enabled");

    const [otherSession] = await db
      .select()
      .from(session)
      .where(eq(session.id, phone));

    expect(otherSession.leagueAdminElevated).toBe(false);
  });

  it("prevents extending an existing elevation", async () => {
    const userId = await createUser("admin");
    const sessionId = await createSession(userId);

    const first = await enableElevation({ userId, sessionId, reason });

    if (first.status !== "enabled") {
      throw new Error("Expected initial elevation to succeed");
    }

    const second = await enableElevation({ userId, sessionId, reason });

    expect(second.status).toBe("invalid-session");

    const [storedSession] = await db
      .select()
      .from(session)
      .where(eq(session.id, sessionId));

    expect(storedSession.leagueAdminElevated).toBe(true);
    expect(storedSession.expiresAt).toEqual(first.expiresAt);

    expect(await db.select().from(auditLogs)).toHaveLength(1);
  });

  it.each([
    "user",
    "scorekeeper",
    "tournamentDirector",
    "leagueAdmin",
    "unknown",
  ])("prevents elevation by %s", async (role) => {
    const userId = await createUser(role);
    const sessionId = await createSession(userId);

    const result = await enableElevation({ userId, sessionId, reason });

    expect(result.status).toBe("forbidden");

    const [storedSession] = await db
      .select()
      .from(session)
      .where(eq(session.id, sessionId));

    expect(storedSession.leagueAdminElevated).toBe(false);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("prevents elevation by a suspended site admin", async () => {
    const userId = await createUser("admin", true);
    const sessionId = await createSession(userId);

    const result = await enableElevation({ userId, sessionId, reason });

    expect(result.status).toBe("forbidden");

    const [storedSession] = await db
      .select()
      .from(session)
      .where(eq(session.id, sessionId));

    expect(storedSession.leagueAdminElevated).toBe(false);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("prevents elevation of another user's session", async () => {
    const userId = await createUser("admin");
    const otherUserId = await createUser("admin");
    const sessionId = await createSession(otherUserId);

    const result = await enableElevation({ userId, sessionId, reason });

    expect(result.status).toBe("invalid-session");

    const [storedSession] = await db
      .select()
      .from(session)
      .where(eq(session.id, sessionId));

    expect(storedSession.leagueAdminElevated).toBe(false);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("rejects an expired session", async () => {
    const userId = await createUser("admin");
    const sessionId = await createSession(userId);

    await db
      .update(session)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(session.id, sessionId));

    const result = await enableElevation({ userId, sessionId, reason });

    expect(result.status).toBe("invalid-session");
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("rejects a nonexistent session", async () => {
    const userId = await createUser("admin");

    const result = await enableElevation({
      userId,
      sessionId: randomUUID(),
      reason,
    });

    expect(result.status).toBe("invalid-session");
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("rolls back elevation when audit validation fails", async () => {
    const userId = await createUser("admin");
    const sessionId = await createSession(userId);

    const [originalSession] = await db
      .select()
      .from(session)
      .where(eq(session.id, sessionId));

    // An invalid reason causes the audit writer to throw after
    // the session update, which must roll back the entire transaction.
    await expect(
      enableElevation({ userId, sessionId, reason: "" }),
    ).rejects.toBeInstanceOf(ZodError);

    const [storedSession] = await db
      .select()
      .from(session)
      .where(eq(session.id, sessionId));

    expect(storedSession.leagueAdminElevated).toBe(false);
    expect(storedSession.expiresAt).toEqual(originalSession.expiresAt);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("allows only one concurrent elevation of the same session", async () => {
    const userId = await createUser("admin");
    const sessionId = await createSession(userId);

    // Start both requests before awaiting either result to simulate
    // simultaneous submissions against the same session.
    const results = await Promise.all([
      enableElevation({ userId, sessionId, reason }),
      enableElevation({ userId, sessionId, reason }),
    ]);

    // Either request may finish first. Exactly one must succeed.
    const statuses = results.map((result) => result.status).sort();

    expect(statuses).toEqual(["enabled", "invalid-session"]);

    const entries = await db.select().from(auditLogs);

    expect(entries).toHaveLength(1);
    expect(entries[0].action).toBe("elevationEnabled");
  });
});

describe("session renewal", () => {
  it("allows ordinary sessions to be extended", async () => {
    const userId = await createUser("user");
    const sessionId = await createSession(userId);
    const expiresAt = new Date(Date.now() + 30 * 86_400_000);

    const [updated] = await db
      .update(session)
      .set({ expiresAt })
      .where(eq(session.id, sessionId))
      .returning();

    expect(updated.expiresAt).toEqual(expiresAt);
  });

  it("prevents extending elevated sessions", async () => {
    const userId = await createUser("admin");
    const sessionId = await createSession(userId);

    const result = await enableElevation({
      userId,
      sessionId,
      reason: "Technical support",
    });

    if (result.status !== "enabled") {
      throw new Error("Expected elevation to succeed");
    }

    // Simulate Better Auth attempting to renew the session
    // using its ordinary 30-day expiration.
    const [updated] = await db
      .update(session)
      .set({
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
      })
      .where(eq(session.id, sessionId))
      .returning();

    expect(updated.expiresAt).toEqual(result.expiresAt);
    expect(updated.leagueAdminElevated).toBe(true);
  });
});
