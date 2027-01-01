import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { assert, beforeEach, describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { payoutTiers, rulesets, tournamentHistory } from "#/db/schema";
import { deleteTournament, transitionTournament } from "./lifecycle.server";
import type { TournamentActionInput } from "./schemas";
import {
  createTournament,
  findTournamentById,
  findTournamentDetails,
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

    assert(warning.status === "confirmation-required");
    const confirmed = await transitionTournament(
      { ...input, confirmedSchedule: { scheduledAt, ...warning.warnings } },
      actorId,
    );

    expect(confirmed.status).toBe("transitioned");
  });

  it("requires confirmation for publication in the past", async () => {
    const ruleset = await createRuleset();

    const past = new Date("2020-01-01T18:00:00Z");
    const draft = await createTournament({
      name: null,
      description: null,
      scheduledAt: past,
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

    const confirmedSchedule = {
      scheduledAt: past,
      inPast: true,
      sameDay: false,
    };
    const result = await transitionTournament(
      { ...input, confirmedSchedule },
      actorId,
    );

    expect(result.status).toBe("transitioned");
  });
});

describe("postponement and rescheduling", () => {
  it("requires a fresh review when the date or warnings change", async () => {
    const published = await createPublishedTournament();
    const postponed = await transition({
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: null,
    });

    const past = new Date("2020-01-01T18:00:00Z");
    const input = {
      ...postponed,
      action: "reschedule",
      scheduledAt: past,
      reason: null,
    } as const;

    const review = await transitionTournament(input, actorId);
    assert(review.status === "confirmation-required");

    const confirmedSchedule = { scheduledAt: past, ...review.warnings };

    // A different past date produces the same warnings.
    const changed = await transitionTournament(
      {
        ...input,
        scheduledAt: new Date("2020-01-02T18:00:00Z"),
        confirmedSchedule,
      },
      actorId,
    );
    expect(changed).toEqual(review);

    // Another tournament now occupies the original date.
    const other = await createTournament({
      name: "Other tournament",
      description: null,
      scheduledAt: past,
      rulesetId: published.rulesetId,
    });
    assert(other.status === "created");

    await transition({
      id: other.id,
      version: 1,
      action: "publish",
      reason: null,
      confirmedSchedule,
    });

    const refreshed = await transitionTournament(
      { ...input, confirmedSchedule },
      actorId,
    );
    expect(refreshed).toEqual({
      status: "confirmation-required",
      warnings: { inPast: true, sameDay: true },
    });
    expect(await getHistory(published.id)).toHaveLength(2);

    assert(refreshed.status === "confirmation-required");
    await transition({
      ...input,
      confirmedSchedule: { scheduledAt: past, ...refreshed.warnings },
    });
    expect(await getHistory(published.id)).toHaveLength(3);
  });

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

describe("cancellation", () => {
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
      .set({
        buyInAmount: 75,
        playerCapacity: 40,
        retiredAt: new Date(),
      })
      .where(eq(rulesets.id, cancelled.rulesetId));

    const details = await findTournamentDetails(cancelled.id, "user");

    expect(details).toMatchObject({
      status: "cancelled",
      ruleset: {
        buyIn: {
          amount: 50,
        },
        playerLimits: {
          cap: 28,
        },
      },
    });
  });

  it("allows cancellation of a postponed tournament", async () => {
    const published = await createPublishedTournament();

    const postponed = await transition({
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: null,
    });

    await transition({
      ...postponed,
      action: "cancel",
      reason: "Unable to find a replacement date",
    });

    expect(await findTournamentById(published.id, "user")).toMatchObject({
      status: "cancelled",
    });

    const history = await getHistory(published.id);

    expect(history.map((entry) => entry.action)).toEqual([
      "published",
      "postponed",
      "cancelled",
    ]);
  });

  it("prevents publishing a cancelled tournament", async () => {
    const cancelled = await createCancelledTournament();

    const result = await transitionTournament(
      {
        id: cancelled.id,
        version: cancelled.version,
        action: "publish",
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "invalid-status" });
    expect(await getHistory(cancelled.id)).toHaveLength(2);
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

describe("tournament details", () => {
  it("returns null for a nonexistent tournament", async () => {
    expect(await findTournamentDetails(randomUUID(), "admin")).toBeNull();
  });

  it.each([
    "user",
    "scorekeeper",
    "tournamentDirector",
  ] as const)("prevents %s from retrieving private tournament details", async (role) => {
    const draft = await createDraft();

    expect(await findTournamentDetails(draft.id, role)).toBeNull();
  });

  it("allows administrators to view an incomplete draft", async () => {
    const draft = await createTournament({
      name: null,
      description: null,
      scheduledAt: null,
      rulesetId: null,
    });

    assert(draft.status === "created");

    const details = await findTournamentDetails(draft.id, "admin");

    expect(details).toMatchObject({
      id: draft.id,
      name: null,
      description: null,
      status: "draft",
      scheduledAt: null,
      ruleset: null,
      history: [],
    });
  });

  it("loads an assigned configuration for a private draft", async () => {
    const draft = await createDraft();

    const details = await findTournamentDetails(draft.id, "admin");

    expect(details).toMatchObject({
      status: "draft",
      ruleset: {
        playerLimits: {
          min: 8,
          cap: 28,
          waitlist: 4,
        },
        buyIn: {
          amount: 50,
          chips: 10000,
        },
      },
      history: [],
    });
  });

  it("returns the effective standalone configuration", async () => {
    const published = await createPublishedTournament();

    const details = await findTournamentDetails(published.id, "user");

    assert(details?.ruleset);

    expect(details.ruleset.buyIn).toStrictEqual({
      amount: 50,
      chips: 10000,
    });

    expect(details.ruleset.payoutTiers).toStrictEqual([
      {
        minPlayers: 8,
        basisPoints: [6000, 4000],
      },
    ]);

    expect(details.ruleset).not.toHaveProperty("lockedAt");
    expect(details.ruleset).not.toHaveProperty("retiredAt");
    expect(details.ruleset).not.toHaveProperty("version");
    expect(details.ruleset).not.toHaveProperty("id");
  });

  it("returns publication history without internal account information", async () => {
    const published = await createPublishedTournament();

    const details = await findTournamentDetails(published.id, "user");

    assert(details);

    expect(details.history).toHaveLength(1);

    expect(details.history[0]).toStrictEqual({
      id: expect.any(String),
      action: "published",
      actorName: "Test Administrator",
      createdAt: expect.any(Date),
      reason: null,
      changes: [],
    });
  });

  it("shows published edits newest first with individual changes", async () => {
    const published = await createPublishedTournament();

    const result = await updateTournament(
      {
        id: published.id,
        version: published.version,
        name: "Spring Tournament",
        description: "Bring snacks.",
        scheduledAt,
        rulesetId: published.rulesetId,
        reason: "Updated event details",
        confirmation: {
          rulesetId: published.rulesetId,
          rulesetVersion: 1,
          inPast: false,
          sameDay: false,
        },
      },
      actorId,
    );

    assert(result.status === "updated");

    const details = await findTournamentDetails(published.id, "user");

    assert(details);

    expect(details.name).toBe("Spring Tournament");
    expect(details.description).toBe("Bring snacks.");

    expect(details.history.map((entry) => entry.action)).toEqual([
      "updated",
      "published",
    ]);

    expect(details.history[0]).toMatchObject({
      actorName: "Test Administrator",
      reason: "Updated event details",
      changes: [
        {
          label: "Tournament name",
          previous: "Winter Tournament",
          current: "Spring Tournament",
        },
        {
          label: "Tournament description",
          previous: null,
          current: "Bring snacks.",
        },
      ],
    });

    expect(details.history[1].changes).toEqual([]);
  });

  it("compares each edit against the preceding configuration", async () => {
    const published = await createPublishedTournament();

    const input = {
      id: published.id,
      version: published.version,
      name: "Second Name",
      confirmation: {
        rulesetId: published.rulesetId,
        rulesetVersion: 1,
        inPast: false,
        sameDay: false,
      },
      description: null,
      scheduledAt,
      rulesetId: published.rulesetId,
      reason: null,
    };

    const first = await updateTournament(input, actorId);

    assert(first.status === "updated");

    const second = await updateTournament(
      {
        ...input,
        version: first.version,
        name: "Third Name",
      },
      actorId,
    );

    assert(second.status === "updated");

    const details = await findTournamentDetails(published.id, "user");

    assert(details);

    expect(details.history[0].changes).toEqual([
      {
        label: "Tournament name",
        previous: "Second Name",
        current: "Third Name",
      },
    ]);

    expect(details.history[1].changes).toEqual([
      {
        label: "Tournament name",
        previous: "Winter Tournament",
        current: "Second Name",
      },
    ]);
  });

  it("shows postponement without inventing configuration changes", async () => {
    const published = await createPublishedTournament();

    await transition({
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: "Snowstorm",
    });

    const details = await findTournamentDetails(published.id, "user");

    assert(details);

    expect(details.status).toBe("postponed");
    expect(details.scheduledAt).toEqual(scheduledAt);

    expect(details.history[0]).toMatchObject({
      action: "postponed",
      reason: "Snowstorm",
      changes: [],
    });
  });

  it("shows the schedule change when a tournament is rescheduled", async () => {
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

    const details = await findTournamentDetails(published.id, "user");

    assert(details);

    expect(details.scheduledAt).toEqual(replacementDate);

    expect(details.history.map((entry) => entry.action)).toEqual([
      "rescheduled",
      "postponed",
      "published",
    ]);

    expect(details.history[0].changes).toHaveLength(1);
    expect(details.history[0].changes[0].label).toBe("Scheduled time");
  });

  it("keeps unrelated tournament history separate", async () => {
    const first = await createCancelledTournament();
    const second = await createPublishedTournament();

    const details = await findTournamentDetails(second.id, "user");

    assert(details);

    expect(details.id).not.toBe(first.id);
    expect(details.history).toHaveLength(1);
    expect(details.history[0].action).toBe("published");
  });

  it("rejects missing cancellation history instead of displaying current rules", async () => {
    const cancelled = await createCancelledTournament();

    // Simulate inconsistent data that bypassed the lifecycle service.
    await db
      .delete(tournamentHistory)
      .where(eq(tournamentHistory.tournamentId, cancelled.id));

    await expect(findTournamentDetails(cancelled.id, "user")).rejects.toThrow(
      "Cancelled tournament is missing its cancellation snapshot",
    );
  });
});
