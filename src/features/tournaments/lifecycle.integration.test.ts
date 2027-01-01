import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { assert, beforeEach, describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { payoutTiers, rulesets, tournamentHistory } from "#/db/schema";
import { findCancellationSnapshot } from "./history.server";
import { deleteTournament, transitionTournament } from "./lifecycle.server";
import type { TournamentActionInput } from "./schemas";
import {
  createTournament,
  findTournamentById,
  updateTournament,
} from "./service.server";

const actorId = "test-admin";
const scheduledAt = new Date("2099-01-17T02:00:00Z");
const replacementDate = new Date("2099-02-14T02:00:00Z");

beforeEach(async () => {
  await db.insert(user).values({
    id: actorId,
    name: "Test Administrator",
    email: "admin@example.com",
    role: "admin",
  });
});

async function createRuleset() {
  const [ruleset] = await db
    .insert(rulesets)
    .values({
      name: randomUUID(),
      minimumPlayers: 8,
      playerCapacity: 28,
      waitlistCapacity: 4,
      buyInAmount: 50,
      buyInVipContribution: 10,
      buyInChips: 10000,
      rebuyLimit: 0,
    })
    .returning();

  await db.insert(payoutTiers).values({
    rulesetId: ruleset.id,
    minimumPlayers: 8,
    payoutBasisPoints: [6000, 4000],
  });

  return ruleset;
}

async function createDraft() {
  const ruleset = await createRuleset();

  const result = await createTournament({
    name: "Winter Tournament",
    description: null,
    scheduledAt,
    rulesetId: ruleset.id,
  });

  assert(result.status === "created");

  return {
    id: result.id,
    version: 1,
    rulesetId: ruleset.id,
  };
}

// Use the actual service to establish preceding lifecycle states.
async function transition(input: TournamentActionInput) {
  const result = await transitionTournament(input, actorId);

  assert(result.status === "transitioned");

  return {
    id: result.id,
    version: result.version,
  };
}

async function createPublishedTournament() {
  const draft = await createDraft();

  const published = await transition({
    id: draft.id,
    version: draft.version,
    action: "publish",
    reason: null,
  });

  return {
    ...published,
    rulesetId: draft.rulesetId,
  };
}

async function createCancelledTournament() {
  const published = await createPublishedTournament();

  const cancelled = await transition({
    id: published.id,
    version: published.version,
    action: "cancel",
    reason: null,
  });

  return {
    ...cancelled,
    rulesetId: published.rulesetId,
  };
}

function getHistory(tournamentId: string) {
  return db
    .select()
    .from(tournamentHistory)
    .where(eq(tournamentHistory.tournamentId, tournamentId))
    .orderBy(asc(tournamentHistory.createdAt), asc(tournamentHistory.id));
}

describe("publication", () => {
  it("publishes a complete draft and records its configuration", async () => {
    const draft = await createDraft();

    const result = await transitionTournament(
      {
        id: draft.id,
        version: draft.version,
        action: "publish",
        reason: "Schedule confirmed",
      },
      actorId,
    );

    expect(result).toEqual({
      status: "transitioned",
      id: draft.id,
      tournamentStatus: "scheduled",
      version: 2,
    });

    expect(await findTournamentById(draft.id, "user")).toMatchObject({
      status: "scheduled",
      scheduledAt,
    });

    const history = await getHistory(draft.id);

    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      actorId,
      action: "published",
      reason: "Schedule confirmed",
      snapshot: {
        schemaVersion: 1,
        name: "Winter Tournament",
        scheduledAt: scheduledAt.toISOString(),
      },
    });
  });

  it("rejects incomplete drafts without creating history", async () => {
    const draft = await createTournament({
      name: null,
      description: null,
      scheduledAt: null,
      rulesetId: null,
    });

    assert(draft.status === "created");

    const result = await transitionTournament(
      {
        id: draft.id,
        version: 1,
        action: "publish",
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "incomplete" });
    expect(await getHistory(draft.id)).toEqual([]);
  });

  it("keeps the assigned ruleset editable after publication", async () => {
    const published = await createPublishedTournament();

    const [ruleset] = await db
      .select()
      .from(rulesets)
      .where(eq(rulesets.id, published.rulesetId));

    expect(ruleset.lockedAt).toBeNull();
  });

  it("requires confirmation for another tournament on the same day", async () => {
    await createPublishedTournament();

    const draft = await createDraft();

    const input = {
      id: draft.id,
      version: draft.version,
      action: "publish",
      reason: null,
    } as const;

    const warning = await transitionTournament(input, actorId);

    expect(warning).toEqual({
      status: "confirmation-required",
      warnings: {
        inPast: false,
        sameDay: true,
      },
    });

    expect(await getHistory(draft.id)).toEqual([]);

    const confirmed = await transitionTournament(
      { ...input, confirmSchedule: true },
      actorId,
    );

    expect(confirmed.status).toBe("transitioned");
  });

  it("requires confirmation for publication in the past", async () => {
    const ruleset = await createRuleset();

    const draft = await createTournament({
      name: null,
      description: null,
      scheduledAt: new Date("2020-01-01T18:00:00Z"),
      rulesetId: ruleset.id,
    });

    assert(draft.status === "created");

    const input = {
      id: draft.id,
      version: 1,
      action: "publish",
      reason: null,
    } as const;

    expect(await transitionTournament(input, actorId)).toEqual({
      status: "confirmation-required",
      warnings: {
        inPast: true,
        sameDay: false,
      },
    });

    const result = await transitionTournament(
      { ...input, confirmSchedule: true },
      actorId,
    );

    expect(result.status).toBe("transitioned");
  });
});

describe("postponement and rescheduling", () => {
  it("preserves the original schedule and remains visible", async () => {
    const published = await createPublishedTournament();

    await transition({
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: "Snowstorm",
    });

    expect(await findTournamentById(published.id, "user")).toMatchObject({
      status: "postponed",
      scheduledAt,
      rulesetId: published.rulesetId,
    });

    const history = await getHistory(published.id);

    expect(history[1]).toMatchObject({
      action: "postponed",
      reason: "Snowstorm",
    });
  });

  it("reschedules a postponed tournament", async () => {
    const published = await createPublishedTournament();

    const postponed = await transition({
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: null,
    });

    await transition({
      ...postponed,
      action: "reschedule",
      scheduledAt: replacementDate,
      reason: "New date confirmed",
    });

    expect(await findTournamentById(published.id, "user")).toMatchObject({
      status: "scheduled",
      scheduledAt: replacementDate,
      version: 4,
    });

    const history = await getHistory(published.id);

    expect(history.map((entry) => entry.action)).toEqual([
      "published",
      "postponed",
      "rescheduled",
    ]);

    expect(history[2].snapshot).toMatchObject({
      scheduledAt: replacementDate.toISOString(),
    });
  });

  it("requires a different date or time when rescheduling", async () => {
    const published = await createPublishedTournament();

    const postponed = await transition({
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: null,
    });

    const result = await transitionTournament(
      {
        ...postponed,
        action: "reschedule",
        scheduledAt,
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "schedule-unchanged" });
    expect(await getHistory(published.id)).toHaveLength(2);
  });

  it("checks scheduling warnings when rescheduling", async () => {
    const published = await createPublishedTournament();

    const postponed = await transition({
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: null,
    });

    const result = await transitionTournament(
      {
        ...postponed,
        action: "reschedule",
        scheduledAt: new Date("2020-01-01T18:00:00Z"),
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({
      status: "confirmation-required",
      warnings: {
        inPast: true,
        sameDay: false,
      },
    });
  });
});

describe("unpublishing and republication", () => {
  it("returns a published tournament to private preparation", async () => {
    const published = await createPublishedTournament();

    await transition({
      id: published.id,
      version: published.version,
      action: "unpublish",
      reason: null,
    });

    expect(await findTournamentById(published.id, "user")).toBeNull();

    expect(await findTournamentById(published.id, "admin")).toMatchObject({
      status: "draft",
      scheduledAt,
      rulesetId: published.rulesetId,
    });

    const history = await getHistory(published.id);

    expect(history.map((entry) => entry.action)).toEqual([
      "published",
      "unpublished",
    ]);
  });

  it("records cumulative private changes when republishing", async () => {
    const published = await createPublishedTournament();

    const draft = await transition({
      id: published.id,
      version: published.version,
      action: "unpublish",
      reason: null,
    });

    const firstEdit = await updateTournament(
      {
        ...draft,
        name: "Temporary name",
        description: null,
        scheduledAt,
        rulesetId: published.rulesetId,
        reason: null,
      },
      actorId,
    );

    assert(firstEdit.status === "updated");

    const secondEdit = await updateTournament(
      {
        id: draft.id,
        version: firstEdit.version,
        name: "Spring Tournament",
        description: "New schedule",
        scheduledAt: replacementDate,
        rulesetId: published.rulesetId,
        reason: null,
      },
      actorId,
    );

    assert(secondEdit.status === "updated");

    await transition({
      id: draft.id,
      version: secondEdit.version,
      action: "publish",
      reason: "Updated event details",
    });

    const history = await getHistory(draft.id);

    expect(history.map((entry) => entry.action)).toEqual([
      "published",
      "unpublished",
      "republished",
    ]);

    expect(history[2].snapshot).toMatchObject({
      name: "Spring Tournament",
      description: "New schedule",
      scheduledAt: replacementDate.toISOString(),
    });
  });
});

describe("cancellation and restoration", () => {
  it("keeps cancelled tournaments visible", async () => {
    const cancelled = await createCancelledTournament();

    expect(await findTournamentById(cancelled.id, "user")).toMatchObject({
      status: "cancelled",
    });

    const history = await getHistory(cancelled.id);

    expect(history.map((entry) => entry.action)).toEqual([
      "published",
      "cancelled",
    ]);
  });

  it("preserves the configuration at cancellation", async () => {
    const cancelled = await createCancelledTournament();

    await db
      .update(rulesets)
      .set({ buyInAmount: 75 })
      .where(eq(rulesets.id, cancelled.rulesetId));

    const snapshot = await findCancellationSnapshot(db, cancelled.id);

    expect(snapshot?.ruleset.buyIn.amount).toBe(50);
  });

  it("restores a cancelled tournament as a private draft", async () => {
    const cancelled = await createCancelledTournament();

    await transition({
      id: cancelled.id,
      version: cancelled.version,
      action: "restore",
      reason: null,
    });

    expect(await findTournamentById(cancelled.id, "user")).toBeNull();

    expect(await findTournamentById(cancelled.id, "admin")).toMatchObject({
      status: "draft",
      rulesetId: cancelled.rulesetId,
    });
  });

  it("requires a replacement when the original ruleset is retired", async () => {
    const cancelled = await createCancelledTournament();

    await db
      .update(rulesets)
      .set({ retiredAt: new Date() })
      .where(eq(rulesets.id, cancelled.rulesetId));

    const result = await transitionTournament(
      {
        id: cancelled.id,
        version: cancelled.version,
        action: "restore",
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "ruleset-retired" });

    expect(await findTournamentById(cancelled.id, "admin")).toMatchObject({
      status: "cancelled",
    });
  });

  it("accepts an active replacement while preserving cancellation history", async () => {
    const cancelled = await createCancelledTournament();
    const replacement = await createRuleset();

    await db
      .update(rulesets)
      .set({ retiredAt: new Date() })
      .where(eq(rulesets.id, cancelled.rulesetId));

    await transition({
      id: cancelled.id,
      version: cancelled.version,
      action: "restore",
      rulesetId: replacement.id,
      reason: null,
    });

    expect(await findTournamentById(cancelled.id, "admin")).toMatchObject({
      status: "draft",
      rulesetId: replacement.id,
    });

    const history = await getHistory(cancelled.id);

    expect(history[2].action).toBe("restored");
    expect(history[2].snapshot).toEqual(history[1].snapshot);
  });
});

describe("lifecycle protection", () => {
  it("rejects invalid transitions", async () => {
    const draft = await createDraft();

    const result = await transitionTournament(
      {
        id: draft.id,
        version: draft.version,
        action: "postpone",
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "invalid-status" });
    expect(await getHistory(draft.id)).toEqual([]);
  });

  it("rejects stale lifecycle requests", async () => {
    const published = await createPublishedTournament();

    const result = await transitionTournament(
      {
        id: published.id,
        version: 1,
        action: "cancel",
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "stale" });
    expect(await getHistory(published.id)).toHaveLength(1);
  });

  it("reports a nonexistent tournament", async () => {
    const result = await transitionTournament(
      {
        id: randomUUID(),
        version: 1,
        action: "publish",
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "not-found" });
  });

  it("rolls back publication when history recording fails", async () => {
    const draft = await createDraft();

    // Force the history insert to fail after the tournament update.
    await expect(
      transitionTournament(
        {
          id: draft.id,
          version: draft.version,
          action: "publish",
          reason: null,
        },
        "nonexistent-user",
      ),
    ).rejects.toThrow();

    expect(await findTournamentById(draft.id, "admin")).toMatchObject({
      status: "draft",
      version: 1,
    });

    expect(await getHistory(draft.id)).toEqual([]);
  });
});

describe("tournament deletion", () => {
  it("deletes a draft without deleting its ruleset", async () => {
    const draft = await createDraft();

    const result = await deleteTournament(draft);

    expect(result).toEqual({ status: "deleted" });
    expect(await findTournamentById(draft.id, "admin")).toBeNull();

    const [ruleset] = await db
      .select()
      .from(rulesets)
      .where(eq(rulesets.id, draft.rulesetId));

    expect(ruleset).toBeDefined();
  });

  it("deletes a cancelled tournament and its history", async () => {
    const cancelled = await createCancelledTournament();

    const result = await deleteTournament(cancelled);

    expect(result).toEqual({ status: "deleted" });
    expect(await findTournamentById(cancelled.id, "admin")).toBeNull();
    expect(await getHistory(cancelled.id)).toEqual([]);
  });

  it("deletes a previously published draft", async () => {
    const published = await createPublishedTournament();

    const draft = await transition({
      id: published.id,
      version: published.version,
      action: "unpublish",
      reason: null,
    });

    expect(await deleteTournament(draft)).toEqual({ status: "deleted" });
    expect(await getHistory(draft.id)).toEqual([]);
  });

  it("prevents deletion of a scheduled tournament", async () => {
    const published = await createPublishedTournament();

    expect(await deleteTournament(published)).toEqual({
      status: "invalid-status",
    });
  });

  it("prevents deletion of a postponed tournament", async () => {
    const published = await createPublishedTournament();

    const postponed = await transition({
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: null,
    });

    expect(await deleteTournament(postponed)).toEqual({
      status: "invalid-status",
    });
  });

  it("rejects stale deletion requests", async () => {
    const draft = await createDraft();

    expect(
      await deleteTournament({
        id: draft.id,
        version: draft.version + 1,
      }),
    ).toEqual({ status: "stale" });
  });

  it("reports a nonexistent tournament", async () => {
    expect(
      await deleteTournament({
        id: randomUUID(),
        version: 1,
      }),
    ).toEqual({ status: "not-found" });
  });
});
