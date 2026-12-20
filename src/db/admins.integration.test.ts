import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { session, user } from "#/db/auth-schema";
import { db } from "#/db/index.server";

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

describe("last active administrator protection", () => {
  it("prevents suspension of the last active administrator", async () => {
    const id = await createUser("admin");

    await expect(
      db.$client.query('UPDATE "user" SET banned = true WHERE id = $1', [id]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "last_active_admin",
    });
  });

  it("prevents demotion of the last active administrator", async () => {
    const id = await createUser("admin");
    const sessionId = await createSession(id);

    await expect(
      db.$client.query('UPDATE "user" SET role = $1 WHERE id = $2', [
        "user",
        id,
      ]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "last_active_admin",
    });

    // A rejected role change must leave the administrator signed in.
    const sessions = await db
      .select()
      .from(session)
      .where(eq(session.userId, id));

    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe(sessionId);
  });

  it("prevents deletion of the last active administrator", async () => {
    const id = await createUser("admin");

    await expect(
      db.$client.query('DELETE FROM "user" WHERE id = $1', [id]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "last_active_admin",
    });
  });

  it("allows suspension when another active administrator exists", async () => {
    const id = await createUser("admin");
    await createUser("admin");

    const [updated] = await db
      .update(user)
      .set({ banned: true })
      .where(eq(user.id, id))
      .returning();

    expect(updated.banned).toBe(true);
  });

  it("allows demotion when another active administrator exists", async () => {
    const id = await createUser("admin");
    await createUser("admin");

    const [updated] = await db
      .update(user)
      .set({ role: "user" })
      .where(eq(user.id, id))
      .returning();

    expect(updated.role).toBe("user");
  });

  it("allows deletion when another active administrator exists", async () => {
    const id = await createUser("admin");
    await createUser("admin");

    const [deleted] = await db.delete(user).where(eq(user.id, id)).returning();

    expect(deleted.id).toBe(id);
  });

  it("excludes suspended administrators from the active count", async () => {
    const id = await createUser("admin");
    await createUser("admin", true);

    await expect(
      db.$client.query('UPDATE "user" SET banned = true WHERE id = $1', [id]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "last_active_admin",
    });
  });

  it("prevents concurrent suspension of both remaining administrators", async () => {
    const firstId = await createUser("admin");
    const secondId = await createUser("admin");

    const second = await db.$client.connect();

    try {
      const {
        rows: [{ pid }],
      } = await second.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");

      const { pending } = await db.transaction(async (tx) => {
        await tx.update(user).set({ banned: true }).where(eq(user.id, firstId));

        // Start the competing suspension before the first transaction commits.
        const pending = Promise.allSettled([
          second.query('UPDATE "user" SET banned = true WHERE id = $1', [
            secondId,
          ]),
        ]);

        // Confirm the second connection is waiting on this transaction.
        await expect
          .poll(async () => {
            const result = await tx.execute<{ blocked: boolean }>(sql`
            SELECT pg_backend_pid() = ANY(pg_blocking_pids(${pid})) AS blocked
          `);

            return result.rows[0].blocked;
          })
          .toBe(true);

        return { pending };
      });

      const [result] = await pending;

      expect(result).toMatchObject({
        status: "rejected",
        reason: {
          code: "23001",
          constraint: "last_active_admin",
        },
      });

      const remaining = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.banned, false));

      expect(remaining).toEqual([{ id: secondId }]);
    } finally {
      second.release();
    }
  });
});

describe("account role constraints", () => {
  it("defaults new accounts to the user role", async () => {
    const id = randomUUID();

    const [account] = await db
      .insert(user)
      .values({
        id,
        name: "Test User",
        email: `${id}@example.test`,
      })
      .returning();

    expect(account.role).toBe("user");
  });

  it.each([
    "",
    "unknown",
    "leagueAdmin",
    "admin,scorekeeper",
  ])("rejects an invalid role: %s", async (role) => {
    const id = await createUser("user");

    await expect(
      db.$client.query('UPDATE "user" SET role = $1 WHERE id = $2', [role, id]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "user_role",
    });
  });

  it("rejects a null role", async () => {
    const id = await createUser("user");

    await expect(
      db.$client.query('UPDATE "user" SET role = NULL WHERE id = $1', [id]),
    ).rejects.toMatchObject({
      code: "23502",
      column: "role",
    });
  });
});

describe("session revocation on role changes", () => {
  it.each([
    ["user", "admin"],
    ["admin", "user"],
    ["scorekeeper", "tournamentDirector"],
    ["tournamentDirector", "scorekeeper"],
  ])("revokes all sessions when changing from %s to %s", async (from, to) => {
    // Ensure demotion is permitted by the last administrator safeguard.
    await createUser("admin");

    const userId = await createUser(from);

    await createSession(userId);
    await createSession(userId);

    await db.update(user).set({ role: to }).where(eq(user.id, userId));

    const sessions = await db
      .select()
      .from(session)
      .where(eq(session.userId, userId));

    expect(sessions).toHaveLength(0);
  });

  it("preserves other users' sessions", async () => {
    const userId = await createUser("user");
    const otherUserId = await createUser("user");

    await createSession(userId);
    const otherSessionId = await createSession(otherUserId);

    await db.update(user).set({ role: "admin" }).where(eq(user.id, userId));

    const sessions = await db
      .select()
      .from(session)
      .where(eq(session.userId, otherUserId));

    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe(otherSessionId);
  });

  it("preserves sessions when the role is unchanged", async () => {
    const userId = await createUser("scorekeeper");
    const sessionId = await createSession(userId);

    await db
      .update(user)
      .set({ role: "scorekeeper" })
      .where(eq(user.id, userId));

    const sessions = await db
      .select()
      .from(session)
      .where(eq(session.userId, userId));

    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe(sessionId);
  });
});
