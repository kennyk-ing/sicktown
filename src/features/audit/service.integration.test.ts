import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { auditLogs } from "#/db/schema";
import { recordAuditLog, tryRecordAuditLog } from "./service.server";

async function createUser(role: string) {
  const id = randomUUID();

  await db.insert(user).values({
    id,
    name: "Test User",
    email: `${id}@example.test`,
    role,
  });

  return id;
}

describe("recordAuditLog", () => {
  it("records an administrative action independently", async () => {
    const actorId = await createUser("admin");
    const targetId = await createUser("user");

    await recordAuditLog({
      actorId,
      targetId,
      action: "accountSuspended",
      reason: "Compromised account",
    });

    const entries = await db.select().from(auditLogs);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorId,
      targetId,
      action: "accountSuspended",
      reason: "Compromised account",
    });
  });

  it("commits the administrative change and audit entry together", async () => {
    const actorId = await createUser("admin");
    const targetId = await createUser("user");

    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({ role: "scorekeeper" })
        .where(eq(user.id, targetId));

      await recordAuditLog(
        {
          actorId,
          targetId,
          action: "roleChanged",
          previousValue: { role: "user" },
          newValue: { role: "scorekeeper" },
        },
        tx,
      );
    });

    // Query outside the transaction to verify both changes persisted.
    const [target] = await db.select().from(user).where(eq(user.id, targetId));

    const entries = await db.select().from(auditLogs);

    expect(target.role).toBe("scorekeeper");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorId,
      targetId,
      action: "roleChanged",
      previousValue: { role: "user" },
      newValue: { role: "scorekeeper" },
    });
  });

  it("rolls back the administrative change when audit validation fails", async () => {
    const actorId = await createUser("admin");
    const targetId = await createUser("user");

    await expect(
      db.transaction(async (tx) => {
        await tx
          .update(user)
          .set({ banned: true })
          .where(eq(user.id, targetId));

        // An empty reason passes TypeScript's string type but fails
        // the runtime validation required for account suspension.
        await recordAuditLog(
          {
            actorId,
            targetId,
            action: "accountSuspended",
            reason: "",
          },
          tx,
        );
      }),
    ).rejects.toBeInstanceOf(ZodError);

    const [target] = await db.select().from(user).where(eq(user.id, targetId));

    expect(target.banned).toBe(false);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("rolls back the audit entry when a later operation fails", async () => {
    const actorId = await createUser("admin");
    const targetId = await createUser("user");

    await expect(
      db.transaction(async (tx) => {
        await recordAuditLog(
          {
            actorId,
            targetId,
            action: "accountRestored",
          },
          tx,
        );

        // Simulate a failure after the audit entry has been inserted
        // but before the transaction commits.
        throw new Error("Simulated transaction failure");
      }),
    ).rejects.toThrow("Simulated transaction failure");

    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("rolls back the administrative change when audit insertion fails", async () => {
    const targetId = await createUser("user");

    await expect(
      db.transaction(async (tx) => {
        await tx
          .update(user)
          .set({ role: "scorekeeper" })
          .where(eq(user.id, targetId));

        // A valid ID format passes Zod validation, but PostgreSQL
        // rejects the audit entry because this user does not exist.
        await recordAuditLog(
          {
            actorId: randomUUID(),
            targetId,
            action: "roleChanged",
            previousValue: { role: "user" },
            newValue: { role: "scorekeeper" },
          },
          tx,
        );
      }),
    ).rejects.toMatchObject({
      cause: {
        code: "23503",
        constraint: "audit_logs_actor_id_user_id_fkey",
      },
    });

    const [target] = await db.select().from(user).where(eq(user.id, targetId));

    expect(target.role).toBe("user");
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });
});

describe("tryRecordAuditLog", () => {
  it("reports an audit failure without throwing", async () => {
    const actorId = randomUUID();
    const targetId = await createUser("user");

    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      // The nonexistent actor causes a foreign key violation.
      await tryRecordAuditLog({
        actorId,
        targetId,
        action: "accountSuspended",
        reason: "Confidential suspension reason",
      });

      expect(error).toHaveBeenCalledExactlyOnceWith(
        "Failed to record administrative audit entry",
        {
          action: "accountSuspended",
          actorId,
          targetId,
        },
      );

      expect(await db.select().from(auditLogs)).toHaveLength(0);
    } finally {
      error.mockRestore();
    }
  });
});
