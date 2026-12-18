import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { auditLogs } from "#/db/schema";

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
  const actorId = await createUser("leagueAdmin");
  const targetId = await createUser("scorekeeper");

  const [entry] = await db
    .insert(auditLogs)
    .values({
      actorId,
      targetId,
      action: "leagueRoleChanged",
      previousValue: { leagueRole: "scorekeeper" },
      newValue: { leagueRole: "tournamentDirector" },
      elevated: false,
    })
    .returning();

  return entry;
}

describe("audit logs", () => {
  it("records administrative actions", async () => {
    const entry = await createAuditLog();

    expect(entry.id).toBeDefined();
    expect(entry.createdAt).toBeInstanceOf(Date);
    expect(entry.action).toBe("leagueRoleChanged");
    expect(entry.previousValue).toEqual({ leagueRole: "scorekeeper" });
    expect(entry.newValue).toEqual({ leagueRole: "tournamentDirector" });
    expect(entry.reason).toBeNull();
    expect(entry.elevated).toBe(false);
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
  it("rejects unknown actions", async () => {
    const actorId = await createUser("admin");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action, elevated)
         VALUES ($1, $1, $2, false)`,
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
        `INSERT INTO audit_logs (actor_id, target_id, action, elevated, reason)
         VALUES ($1, $1, 'elevationEnabled', false, $2)`,
        [actorId, reason],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_reason",
    });
  });

  it.each([
    "elevationEnabled",
    "siteAdminGranted",
    "siteAdminRevoked",
    "accountSuspended",
  ])("requires a reason for %s", async (action) => {
    const actorId = await createUser("admin");
    const targetId =
      action === "elevationEnabled" ? actorId : await createUser("user");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action, elevated)
         VALUES ($1, $2, $3, false)`,
        [actorId, targetId, action],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_reason_required",
    });
  });

  it("requires a reason for elevated changes to one's own league role", async () => {
    const actorId = await createUser("admin");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action, elevated)
         VALUES ($1, $1, 'leagueRoleChanged', true)`,
        [actorId],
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
        targetId: actorId,
        action: "elevationEnabled",
        elevated: false,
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
         (actor_id, target_id, action, elevated, previous_value)
       VALUES ($1, $1, 'leagueRoleChanged', false, $2)`,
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
         (actor_id, target_id, action, elevated, new_value)
       VALUES ($1, $1, 'leagueRoleChanged', false, $2)`,
        [actorId, value],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_new_value",
    });
  });

  it.each([
    "elevationEnabled",
    "elevationDisabled",
  ])("rejects %s targeting another user", async (action) => {
    const actorId = await createUser("admin");
    const targetId = await createUser("admin");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs
         (actor_id, target_id, action, elevated, reason)
       VALUES ($1, $2, $3, $4, $5)`,
        [
          actorId,
          targetId,
          action,
          action === "elevationDisabled",
          "Technical support",
        ],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "audit_logs_elevation_target",
    });
  });

  it("rejects a nonexistent actor", async () => {
    const targetId = await createUser("user");

    await expect(
      db.$client.query(
        `INSERT INTO audit_logs (actor_id, target_id, action, elevated)
       VALUES ($1, $2, 'sessionsRevoked', false)`,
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
        `INSERT INTO audit_logs (actor_id, target_id, action, elevated)
       VALUES ($1, $2, 'sessionsRevoked', false)`,
        [actorId, randomUUID()],
      ),
    ).rejects.toMatchObject({
      code: "23503",
      constraint: "audit_logs_target_id_user_id_fkey",
    });
  });

  it("prevents deletion of a referenced actor", async () => {
    const entry = await createAuditLog();
    await createUser("leagueAdmin");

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
