import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { auditLogs, players } from "#/db/schema";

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

async function createAuditLog() {
  const actorId = await createUser("admin");
  const targetId = await createUser("user");

  const [entry] = await db
    .insert(auditLogs)
    .values({
      actorId,
      targetId,
      action: "roleChanged",
      previousValue: { role: "scorekeeper" },
      newValue: { role: "tournamentDirector" },
    })
    .returning();

  return entry;
}

describe("audit logs", () => {
  it("preserves historical role names in audit snapshots", async () => {
    const entry = await createAuditLog();

    expect(entry.id).toBeDefined();
    expect(entry.createdAt).toBeInstanceOf(Date);
    expect(entry.action).toBe("roleChanged");
    expect(entry.previousValue).toEqual({ role: "scorekeeper" });
    expect(entry.newValue).toEqual({ role: "tournamentDirector" });
    expect(entry.reason).toBeNull();
  });

  it("prevents modification of audit records", async () => {
    const entry = await createAuditLog();

    await expect(
      db.$client.query("UPDATE audit_logs SET reason = $1 WHERE id = $2", [
        "Modified reason",
        entry.id,
      ]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "audit_logs_immutable",
    });
  });

  it("prevents deletion of audit records", async () => {
    const entry = await createAuditLog();

    await expect(
      db.$client.query("DELETE FROM audit_logs WHERE id = $1", [entry.id]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "audit_logs_immutable",
    });
  });
});

describe("audit log constraints", () => {
  it.each([
    "playerBanned",
    "playerReinstated",
  ] as const)("requires a player and a reason for %s", async (action) => {
    const actorId = await createUser("admin");
    const [player] = await db
      .insert(players)
      .values({ firstName: "Test", lastName: "Player" })
      .returning();
    const entry = { actorId, action, targetPlayerId: player.id };

    await expect(db.insert(auditLogs).values(entry)).rejects.toMatchObject({
      cause: { code: "23514", constraint: "audit_logs_reason_required" },
    });

    const [saved] = await db
      .insert(auditLogs)
      .values({ ...entry, reason: "League decision" })
      .returning();
    expect(saved).toMatchObject({ ...entry, targetId: null });
  });

  it.each([
    ["playerBanned", true, false],
    ["playerReinstated", true, true],
    ["roleChanged", false, true],
    ["roleChanged", false, false],
  ] as const)("checks the target for %s (account %s, player %s)", async (action, accountTarget, playerTarget) => {
    const actorId = await createUser("admin");
    const [player] = await db
      .insert(players)
      .values({ firstName: "Test", lastName: "Player" })
      .returning();
    await expect(
      db.insert(auditLogs).values({
        actorId,
        action,
        targetId: accountTarget ? actorId : null,
        targetPlayerId: playerTarget ? player.id : null,
        reason: "League decision",
      }),
    ).rejects.toMatchObject({
      cause: { code: "23514", constraint: "audit_logs_target" },
    });
  });

  it("rejects unknown actions", async () => {
    const actorId = await createUser("admin");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action)
         VALUES ($1, $1, $2)`,
        [actorId, "unknownAction"],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_action",
    });
  });

  it.each([
    ["empty", ""],
    ["whitespace", "   "],
    ["tabs and newlines", "\t\n"],
    ["over 500 characters", "a".repeat(501)],
  ])("rejects %s reasons", async (_, reason) => {
    const actorId = await createUser("admin");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action, reason)
         VALUES ($1, $1, 'accountSuspended', $2)`,
        [actorId, reason],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_reason",
    });
  });

  it("requires a reason for account suspension", async () => {
    const actorId = await createUser("admin");
    const targetId = await createUser("user");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action)
         VALUES ($1, $2, $3)`,
        [actorId, targetId, "accountSuspended"],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_reason_required",
    });
  });

  it("accepts a reason of exactly 500 characters", async () => {
    const actorId = await createUser("admin");
    const reason = "a".repeat(500);

    const [entry] = await db
      .insert(auditLogs)
      .values({
        actorId,
        targetId: await createUser("user"),
        action: "accountSuspended",
        reason,
      })
      .returning();

    expect(entry.reason).toBe(reason);
  });

  it.each([
    ["array", "[]"],
    ["string", '"scorekeeper"'],
    ["number", "42"],
    ["boolean", "true"],
    ["JSON null", "null"],
  ])("rejects %s as a previous value", async (_, value) => {
    const actorId = await createUser("admin");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs
         (actor_id, target_id, action, previous_value)
       VALUES ($1, $1, 'roleChanged', $2)`,
        [actorId, value],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_previous_value",
    });
  });

  it.each([
    ["array", "[]"],
    ["string", '"scorekeeper"'],
    ["number", "42"],
    ["boolean", "true"],
    ["JSON null", "null"],
  ])("rejects a %s as a new value", async (_, value) => {
    const actorId = await createUser("admin");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs
         (actor_id, target_id, action, new_value)
       VALUES ($1, $1, 'roleChanged', $2)`,
        [actorId, value],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_new_value",
    });
  });

  it("rejects a nonexistent actor", async () => {
    const targetId = await createUser("user");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action)
       VALUES ($1, $2, 'accountRestored')`,
        [randomUUID(), targetId],
      ),
    ).rejects.toMatchObject({
      code: "23503",
      constraint: "audit_logs_actor_id_user_id_fkey",
    });
  });

  it("rejects a nonexistent target", async () => {
    const actorId = await createUser("admin");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action)
       VALUES ($1, $2, 'accountRestored')`,
        [actorId, randomUUID()],
      ),
    ).rejects.toMatchObject({
      code: "23503",
      constraint: "audit_logs_target_id_user_id_fkey",
    });
  });

  it("prevents deletion of a referenced actor", async () => {
    const entry = await createAuditLog();
    await createUser("admin");

    await expect(
      db.$client.query('DELETE FROM "user" WHERE id = $1', [entry.actorId]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "audit_logs_actor_id_user_id_fkey",
    });
  });

  it("prevents deletion of a referenced target", async () => {
    const entry = await createAuditLog();

    await expect(
      db.$client.query('DELETE FROM "user" WHERE id = $1', [entry.targetId]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "audit_logs_target_id_user_id_fkey",
    });
  });
});
