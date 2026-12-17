import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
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

describe("last active administrator protection", () => {
  describe.each(["admin", "leagueAdmin"])("%s", (role) => {
    it("prevents suspension of the last active administrator", async () => {
      const id = await createUser(role);

      await expect(
        db.$client.query('UPDATE "user" SET banned = true WHERE id = $1', [id]),
      ).rejects.toMatchObject({
        code: "23001",
        constraint: "last_active_admin",
      });
    });

    it("prevents demotion of the last active administrator", async () => {
      const id = await createUser(role);

      await expect(
        db.$client.query('UPDATE "user" SET role = $1 WHERE id = $2', [
          "user",
          id,
        ]),
      ).rejects.toMatchObject({
        code: "23001",
        constraint: "last_active_admin",
      });
    });

    it("prevents deletion of the last active administrator", async () => {
      const id = await createUser(role);

      await expect(
        db.$client.query('DELETE FROM "user" WHERE id = $1', [id]),
      ).rejects.toMatchObject({
        code: "23001",
        constraint: "last_active_admin",
      });
    });

    it("allows suspension when another active administrator exists", async () => {
      const id = await createUser(role);
      await createUser(role);

      const [updated] = await db
        .update(user)
        .set({ banned: true })
        .where(eq(user.id, id))
        .returning();

      expect(updated.banned).toBe(true);
    });

    it("allows demotion when another active administrator exists", async () => {
      const id = await createUser(role);
      await createUser(role);

      const [updated] = await db
        .update(user)
        .set({ role: "user" })
        .where(eq(user.id, id))
        .returning();

      expect(updated.role).toBe("user");
    });

    it("allows deletion when another active administrator exists", async () => {
      const id = await createUser(role);
      await createUser(role);

      const [deleted] = await db
        .delete(user)
        .where(eq(user.id, id))
        .returning();

      expect(deleted.id).toBe(id);
    });

    it("excludes suspended administrators from the active count", async () => {
      const id = await createUser(role);
      await createUser(role, true);

      await expect(
        db.$client.query('UPDATE "user" SET banned = true WHERE id = $1', [id]),
      ).rejects.toMatchObject({
        code: "23001",
        constraint: "last_active_admin",
      });
    });

    it("requires another administrator of the same role", async () => {
      const id = await createUser(role);
      const otherRole = role === "admin" ? "leagueAdmin" : "admin";

      await createUser(otherRole);

      await expect(
        db.$client.query('UPDATE "user" SET banned = true WHERE id = $1', [id]),
      ).rejects.toMatchObject({
        code: "23001",
        constraint: "last_active_admin",
      });
    });

    it("counts administrators holding both roles", async () => {
      const id = await createUser(role);
      await createUser("admin,leagueAdmin");

      const [updated] = await db
        .update(user)
        .set({ banned: true })
        .where(eq(user.id, id))
        .returning();

      expect(updated.banned).toBe(true);
    });
  });

  it("allows removing one administrative role while retaining another", async () => {
    const id = await createUser("admin,leagueAdmin");
    await createUser("leagueAdmin");

    const [updated] = await db
      .update(user)
      .set({ role: "admin" })
      .where(eq(user.id, id))
      .returning();

    expect(updated.role).toBe("admin");
  });

  it("protects a dual administrator who is the last holder of one role", async () => {
    const id = await createUser("admin,leagueAdmin");
    await createUser("admin");

    await expect(
      db.$client.query('UPDATE "user" SET banned = true WHERE id = $1', [id]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "last_active_admin",
    });
  });

  it("does not count malformed role assignments as active administrators", async () => {
    const id = await createUser("admin");
    await createUser("admin,invalid");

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
