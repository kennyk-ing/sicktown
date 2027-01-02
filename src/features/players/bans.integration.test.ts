import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import type { Account } from "#/auth/policies";
import type { Role } from "#/auth/roles";
import { session, user } from "#/db/auth-schema";
import { db, type Transaction } from "#/db/index.server";
import { auditLogs, players } from "#/db/schema";
import { findPlayerBanDetails, setPlayerBanned } from "./bans.server";

async function createAccount(role: Role = "user"): Promise<Account> {
  const id = randomUUID();

  await db.insert(user).values({
    id,
    name: "Test User",
    email: `${id}@example.test`,
    role,
  });

  return { id, role };
}

async function createPlayer(
  userId: string | null = null,
  bannedAt: Date | null = null,
) {
  const [player] = await db
    .insert(players)
    .values({
      firstName: "Test",
      lastName: "Player",
      userId,
      bannedAt,
    })
    .returning();

  return player;
}

async function createSession(
  userId: string,
  database: Pick<typeof db, "insert"> = db,
) {
  const id = randomUUID();

  await database.insert(session).values({
    id,
    userId,
    token: randomUUID(),
    expiresAt: new Date(Date.now() + 86_400_000),
  });

  return id;
}

async function readBan(playerId: string) {
  const [player] = await db
    .select({ bannedAt: players.bannedAt })
    .from(players)
    .where(eq(players.id, playerId));

  return player.bannedAt;
}

function ban(playerId: string, actor: Account, expectedBanVersion = 1) {
  return setPlayerBanned(
    { playerId, expectedBanVersion, banned: true, reason: "League decision" },
    actor,
  );
}

function reinstate(playerId: string, actor: Account, expectedBanVersion = 1) {
  return setPlayerBanned(
    { playerId, expectedBanVersion, banned: false, reason: "Appeal accepted" },
    actor,
  );
}

describe("player ban details", () => {
  it("distinguishes a missing player from one with no history", async () => {
    const player = await createPlayer();
    expect(await findPlayerBanDetails(randomUUID())).toBeNull();
    expect(await findPlayerBanDetails(player.id)).toEqual({
      bannedAt: null,
      banVersion: 1,
      history: [],
    });
  });

  it("returns only the requested player's history, newest first", async () => {
    const actor = await createAccount("admin");
    const player = await createPlayer();
    const other = await createPlayer();
    await ban(player.id, actor);
    await ban(other.id, actor);
    expect((await findPlayerBanDetails(player.id))?.bannedAt).toBeInstanceOf(
      Date,
    );
    await reinstate(player.id, actor, 2);

    expect(await findPlayerBanDetails(player.id)).toEqual({
      bannedAt: null,
      banVersion: 3,
      history: [
        {
          id: expect.any(String),
          createdAt: expect.any(Date),
          actorName: "Test User",
          action: "playerReinstated",
          reason: "Appeal accepted",
        },
        {
          id: expect.any(String),
          createdAt: expect.any(Date),
          actorName: "Test User",
          action: "playerBanned",
          reason: "League decision",
        },
      ],
    });
  });
});

describe("player bans", () => {
  it("bans a player without an account and records the reason", async () => {
    const actor = await createAccount("admin");
    const player = await createPlayer();

    expect(await ban(player.id, actor)).toEqual({ status: "updated" });
    expect(await readBan(player.id)).toBeInstanceOf(Date);

    const entries = await db.select().from(auditLogs);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: "playerBanned",
      actorId: actor.id,
      targetId: null,
      targetPlayerId: player.id,
      reason: "League decision",
    });
  });

  it("revokes all of the player's sessions and preserves other sessions", async () => {
    const actor = await createAccount("admin");
    const account = await createAccount();
    const player = await createPlayer(account.id);

    await createSession(account.id);
    await createSession(account.id);
    const actorSession = await createSession(actor.id);

    expect(await ban(player.id, actor)).toEqual({ status: "updated" });

    const remaining = await db.select({ id: session.id }).from(session);

    expect(remaining).toEqual([{ id: actorSession }]);

    // The player record is the only source of league ban status.
    const [target] = await db
      .select({ banned: user.banned })
      .from(user)
      .where(eq(user.id, account.id));

    expect(target.banned).toBe(false);
  });

  it("reinstates a player without restoring revoked sessions", async () => {
    const actor = await createAccount("admin");
    const account = await createAccount();
    const player = await createPlayer(account.id);

    await createSession(account.id);
    await ban(player.id, actor);

    expect(await reinstate(player.id, actor, 2)).toEqual({ status: "updated" });
    expect(await readBan(player.id)).toBeNull();
    expect(await db.select().from(session)).toHaveLength(0);

    const entries = await db.select().from(auditLogs);

    expect(entries).toHaveLength(2);
    expect(entries).toContainEqual(
      expect.objectContaining({
        action: "playerReinstated",
        actorId: actor.id,
        targetPlayerId: player.id,
        reason: "Appeal accepted",
      }),
    );
  });

  it.each([
    "user",
    "scorekeeper",
    "tournamentDirector",
  ] as const)("prevents a %s from banning or reinstating players", async (role) => {
    const actor = await createAccount(role);
    const eligible = await createPlayer();
    const banned = await createPlayer(null, new Date());

    expect(await ban(eligible.id, actor)).toEqual({ status: "forbidden" });
    expect(await reinstate(banned.id, actor)).toEqual({ status: "forbidden" });

    expect(await readBan(eligible.id)).toBeNull();
    expect(await readBan(banned.id)).toEqual(banned.bannedAt);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("prevents administrators from banning themselves", async () => {
    const actor = await createAccount("admin");
    await createAccount("admin");
    const player = await createPlayer(actor.id);

    expect(await ban(player.id, actor)).toEqual({
      status: "protected-player",
    });

    expect(await readBan(player.id)).toBeNull();
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("reports a nonexistent player", async () => {
    const actor = await createAccount("admin");

    expect(await ban(randomUUID(), actor)).toEqual({
      status: "player-not-found",
    });
  });

  it("preserves the original ban when a duplicate request arrives", async () => {
    const actor = await createAccount("admin");
    const player = await createPlayer(null, new Date());

    expect(await ban(player.id, actor)).toEqual({ status: "status-changed" });

    expect(await readBan(player.id)).toEqual(player.bannedAt);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("ignores redundant reinstatement requests", async () => {
    const actor = await createAccount("admin");
    const player = await createPlayer();

    expect(await reinstate(player.id, actor)).toEqual({
      status: "status-changed",
    });

    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("records only one ban for competing requests", async () => {
    const first = await createAccount("admin");
    const second = await createAccount("admin");
    const player = await createPlayer();

    const results = await Promise.all([
      ban(player.id, first),
      ban(player.id, second),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "status-changed",
      "updated",
    ]);

    expect(await db.select().from(auditLogs)).toHaveLength(1);
  });

  it("rejects an old reinstatement after a new ban replaces the original", async () => {
    const actor = await createAccount("admin");
    const player = await createPlayer();

    expect(await ban(player.id, actor)).toEqual({ status: "updated" });
    expect(await reinstate(player.id, actor, 2)).toEqual({ status: "updated" });
    expect(await ban(player.id, actor, 3)).toEqual({ status: "updated" });

    expect(await reinstate(player.id, actor, 2)).toEqual({
      status: "status-changed",
    });
    expect(await readBan(player.id)).toBeInstanceOf(Date);
    expect(await db.select().from(auditLogs)).toHaveLength(3);
  });

  it("rolls back the ban and session revocation when audit validation fails", async () => {
    const actor = await createAccount("admin");
    const account = await createAccount();
    const player = await createPlayer(account.id);
    const sessionId = await createSession(account.id);

    await expect(
      setPlayerBanned(
        {
          playerId: player.id,
          expectedBanVersion: 1,
          banned: true,
          reason: "   ",
        },
        actor,
      ),
    ).rejects.toBeInstanceOf(ZodError);

    expect(await readBan(player.id)).toBeNull();
    expect((await findPlayerBanDetails(player.id))?.banVersion).toBe(1);
    expect(await db.select({ id: session.id }).from(session)).toEqual([
      { id: sessionId },
    ]);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("rolls back reinstatement when the audit entry cannot be inserted", async () => {
    const player = await createPlayer(null, new Date());

    // Simulate an audit write failure using a nonexistent actor.
    const actor: Account = { id: randomUUID(), role: "admin" };

    await expect(reinstate(player.id, actor)).rejects.toMatchObject({
      cause: {
        code: "23503",
        constraint: "audit_logs_actor_id_user_id_fkey",
      },
    });

    expect(await readBan(player.id)).toEqual(player.bannedAt);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });
});

async function waitForBlockedQuery(tx: Transaction) {
  // Confirm the competing operation is waiting on this transaction before committing.
  await expect
    .poll(async () => {
      const result = await tx.execute<{ blocked: boolean }>(sql`
      SELECT EXISTS (
        SELECT 1 FROM pg_locks
        WHERE NOT granted
          AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
      ) AS blocked
    `);
      return result.rows[0].blocked;
    })
    .toBe(true);
}

describe("session creation during player bans", () => {
  it("rejects new sessions until the player is reinstated", async () => {
    const actor = await createAccount("admin");
    const account = await createAccount();
    const player = await createPlayer(account.id);
    await ban(player.id, actor);

    await expect(createSession(account.id)).rejects.toMatchObject({
      cause: { code: "23001", constraint: "player_banned" },
    });

    await reinstate(player.id, actor, 2);
    await expect(createSession(account.id)).resolves.toBeDefined();
  });

  it("rejects a session when the ban commits first", async () => {
    const account = await createAccount();
    const player = await createPlayer(account.id);

    const { pending } = await db.transaction(async (tx) => {
      await tx
        .update(players)
        .set({ bannedAt: new Date() })
        .where(eq(players.id, player.id));
      const pending = Promise.allSettled([createSession(account.id)]);
      await waitForBlockedQuery(tx);
      return { pending };
    });

    expect(await pending).toMatchObject([
      {
        status: "rejected",
        reason: { cause: { code: "23001", constraint: "player_banned" } },
      },
    ]);
    expect(await db.select().from(session)).toHaveLength(0);
  });

  it("revokes the new session when sign-in commits first", async () => {
    const actor = await createAccount("admin");
    const account = await createAccount();
    const player = await createPlayer(account.id);

    const { pending } = await db.transaction(async (tx) => {
      await createSession(account.id, tx);
      const pending = Promise.allSettled([ban(player.id, actor)]);
      await waitForBlockedQuery(tx);
      return { pending };
    });

    expect(await pending).toEqual([
      { status: "fulfilled", value: { status: "updated" } },
    ]);
    expect(await db.select().from(session)).toHaveLength(0);
  });
});

describe("account links during player bans", () => {
  const violation = {
    cause: { code: "23001", constraint: "banned_player_account_link" },
  };

  it("requires reinstatement before linking an existing account", async () => {
    const actor = await createAccount("admin");
    const account = await createAccount();
    const player = await createPlayer(null, new Date());
    await createSession(account.id);

    const link = () =>
      db
        .update(players)
        .set({ userId: account.id })
        .where(eq(players.id, player.id))
        .returning({ userId: players.userId });

    await expect(link()).rejects.toMatchObject(violation);
    await reinstate(player.id, actor);
    expect(await link()).toEqual([{ userId: account.id }]);
  });

  it("rejects a new banned profile linked to an ordinary account", async () => {
    const account = await createAccount();
    await expect(createPlayer(account.id, new Date())).rejects.toMatchObject(
      violation,
    );
  });

  it("prevents unlinking or replacing the account during a ban", async () => {
    const actor = await createAccount("admin");
    const account = await createAccount();
    const replacement = await createAccount();
    const player = await createPlayer(account.id);
    await ban(player.id, actor);

    for (const userId of [null, replacement.id]) {
      await expect(
        db.update(players).set({ userId }).where(eq(players.id, player.id)),
      ).rejects.toMatchObject(violation);
    }
  });

  it("rejects linking and banning in the same update", async () => {
    const account = await createAccount();
    const player = await createPlayer();
    await expect(
      db
        .update(players)
        .set({ userId: account.id, bannedAt: new Date() })
        .where(eq(players.id, player.id)),
    ).rejects.toMatchObject(violation);
  });
});
