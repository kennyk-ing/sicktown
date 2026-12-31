import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { rulesets, tournamentHistory, tournaments } from "#/db/schema";

async function createRuleset() {
  const [ruleset] = await db
    .insert(rulesets)
    .values({
      name: "Test Rules",
      minimumPlayers: 8,
      playerCapacity: 20,
      waitlistCapacity: 0,
      buyInAmount: 50,
      buyInVipContribution: 0,
      buyInChips: 10000,
      rebuyLimit: 1,
    })
    .returning({ id: rulesets.id });

  return ruleset;
}

async function createTournament() {
  const ruleset = await createRuleset();

  const [tournament] = await db
    .insert(tournaments)
    .values({
      status: "scheduled",
      scheduledAt: new Date("2027-01-17T02:00:00Z"),
      rulesetId: ruleset.id,
    })
    .returning();

  return tournament;
}

async function createHistoryContext() {
  const tournament = await createTournament();

  const [actor] = await db
    .insert(user)
    .values({
      id: "test-admin",
      name: "Test Administrator",
      email: "admin@example.com",
      role: "admin",
    })
    .returning({ id: user.id });

  return {
    tournamentId: tournament.id,
    actorId: actor.id,
  };
}

describe("tournament constraints", () => {
  it("allows an incomplete draft", async () => {
    const [tournament] = await db.insert(tournaments).values({}).returning();

    expect(tournament).toMatchObject({
      status: "draft",
      name: null,
      description: null,
      scheduledAt: null,
      rulesetId: null,
      version: 1,
    });
  });

  it("allows a draft with a tentative schedule", async () => {
    const scheduledAt = new Date("2027-01-17T02:00:00Z");

    const [tournament] = await db
      .insert(tournaments)
      .values({ scheduledAt })
      .returning();

    expect(tournament).toMatchObject({
      status: "draft",
      scheduledAt,
      rulesetId: null,
    });
  });

  it.each([
    "scheduled",
    "postponed",
    "cancelled",
  ])("requires a schedule for a %s tournament", async (status) => {
    const ruleset = await createRuleset();

    await expect(
      db.$client.query(
        "INSERT INTO tournaments (status, ruleset_id) VALUES ($1, $2)",
        [status, ruleset.id],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournaments_schedule",
    });
  });

  it.each([
    "scheduled",
    "postponed",
    "cancelled",
  ])("requires a ruleset for a %s tournament", async (status) => {
    await expect(
      db.$client.query(
        "INSERT INTO tournaments (status, scheduled_at) VALUES ($1, now())",
        [status],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournaments_ruleset",
    });
  });

  it("rejects an unknown status", async () => {
    const ruleset = await createRuleset();

    await expect(
      db.$client.query(
        `INSERT INTO tournaments (status, scheduled_at, ruleset_id)
         VALUES ('invalid', now(), $1)`,
        [ruleset.id],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournaments_status",
    });
  });

  it("rejects a blank name", async () => {
    await expect(
      db.$client.query("INSERT INTO tournaments (name) VALUES ($1)", [
        " \t\n ",
      ]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournaments_name",
    });
  });

  it("rejects a blank description", async () => {
    await expect(
      db.$client.query("INSERT INTO tournaments (description) VALUES ($1)", [
        " \t\n ",
      ]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournaments_description",
    });
  });

  it("rejects a nonpositive version", async () => {
    await expect(
      db.$client.query("INSERT INTO tournaments (version) VALUES (0)"),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournaments_version",
    });
  });

  it("allows multiple tournaments at the same time", async () => {
    const tournament = await createTournament();

    const [second] = await db
      .insert(tournaments)
      .values({
        status: "scheduled",
        scheduledAt: tournament.scheduledAt,
        rulesetId: tournament.rulesetId,
      })
      .returning();

    expect(second.id).not.toBe(tournament.id);
    expect(second.scheduledAt).toEqual(tournament.scheduledAt);
  });

  it("prevents deletion of a ruleset assigned to a tournament", async () => {
    const tournament = await createTournament();

    await expect(
      db.$client.query("DELETE FROM rulesets WHERE id = $1", [
        tournament.rulesetId,
      ]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "tournaments_ruleset_id_rulesets_id_fkey",
    });
  });
});

describe("tournament history constraints", () => {
  it("rejects an unknown history action", async () => {
    const { tournamentId, actorId } = await createHistoryContext();

    await expect(
      db.$client.query(
        `INSERT INTO tournament_history
           (tournament_id, actor_id, action, snapshot)
         VALUES ($1, $2, 'invalid', '{}')`,
        [tournamentId, actorId],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournament_history_action",
    });
  });

  it.each([
    "[]",
    "null",
    "42",
    '"text"',
  ])("rejects a non-object snapshot of %s", async (snapshot) => {
    const { tournamentId, actorId } = await createHistoryContext();

    await expect(
      db.$client.query(
        `INSERT INTO tournament_history
             (tournament_id, actor_id, action, snapshot)
           VALUES ($1, $2, 'published', $3)`,
        [tournamentId, actorId, snapshot],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournament_history_snapshot",
    });
  });

  it.each([
    { label: "blank", reason: " \t\n " },
    { label: "overlong", reason: "a".repeat(501) },
  ])("rejects a $label reason", async ({ reason }) => {
    const { tournamentId, actorId } = await createHistoryContext();

    await expect(
      db.$client.query(
        `INSERT INTO tournament_history
           (tournament_id, actor_id, action, snapshot, reason)
         VALUES ($1, $2, 'published', '{}', $3)`,
        [tournamentId, actorId, reason],
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "tournament_history_reason",
    });
  });

  it("preserves the actor referenced by a history entry", async () => {
    const context = await createHistoryContext();

    await db.insert(tournamentHistory).values({
      ...context,
      action: "published",
      snapshot: {},
    });

    await expect(
      db.$client.query('DELETE FROM "user" WHERE id = $1', [context.actorId]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "tournament_history_actor_id_user_id_fkey",
    });
  });

  it("removes history when its tournament is deleted", async () => {
    const context = await createHistoryContext();

    await db.insert(tournamentHistory).values({
      ...context,
      action: "published",
      snapshot: {},
    });

    await db
      .delete(tournaments)
      .where(eq(tournaments.id, context.tournamentId));

    const history = await db
      .select()
      .from(tournamentHistory)
      .where(eq(tournamentHistory.tournamentId, context.tournamentId));

    expect(history).toHaveLength(0);
  });
});
