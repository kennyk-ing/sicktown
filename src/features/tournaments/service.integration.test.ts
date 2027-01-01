import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { assert, describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import {
  addOnOptions,
  payoutTiers,
  rebuyOptions,
  rulesets,
  tournamentHistory,
  tournaments,
} from "#/db/schema";
import { transitionTournament } from "./lifecycle.server";
import type { CreateTournamentInput } from "./schemas";
import {
  createTournament,
  findTournamentById,
  listEligibleRulesets,
  listTournaments,
  updateTournament,
} from "./service.server";

const emptyDraft: CreateTournamentInput = {
  name: null,
  description: null,
  scheduledAt: null,
  rulesetId: null,
};

const scheduledAt = new Date("2027-01-17T02:00:00Z");

const actorId = "test-admin";

async function createActor() {
  await db.insert(user).values({
    id: actorId,
    name: "Test Administrator",
    email: "admin@example.com",
    role: "admin",
  });
}

async function createRuleset(
  options: { retired?: boolean; locked?: boolean; satellite?: boolean } = {},
) {
  const [ruleset] = await db
    .insert(rulesets)
    .values({
      name: randomUUID(),
      minimumPlayers: 8,
      playerCapacity: 20,
      waitlistCapacity: 0,
      buyInAmount: 50,
      buyInVipContribution: options.satellite ? 50 : 10,
      buyInChips: 10000,
      rebuyLimit: 0,
    })
    .returning();

  // Satellite rulesets can contribute the entire buy-in to the VIP pot.
  if (!options.satellite) {
    await db.insert(payoutTiers).values({
      rulesetId: ruleset.id,
      minimumPlayers: 8,
      payoutBasisPoints: [6000, 4000],
    });
  }

  // Finish configuring the ruleset before locking it. Database triggers
  // prevent changes to a locked ruleset and its associated options.
  if (options.locked || options.retired) {
    const [updated] = await db
      .update(rulesets)
      .set({
        lockedAt: options.locked ? new Date() : null,
        retiredAt: options.retired ? new Date() : null,
      })
      .where(eq(rulesets.id, ruleset.id))
      .returning();

    return updated;
  }

  return ruleset;
}

async function createDraft(input: CreateTournamentInput = emptyDraft) {
  const result = await createTournament(input);

  assert(result.status === "created");

  const tournament = await findTournamentById(result.id, "admin");

  assert(tournament);

  return tournament;
}

async function createTournamentList() {
  const ruleset = await createRuleset();

  await db.insert(tournaments).values([
    {
      name: "Private",
      status: "draft",
    },
    {
      name: "Upcoming",
      status: "scheduled",
      scheduledAt,
      rulesetId: ruleset.id,
    },
    {
      name: "Postponed",
      status: "postponed",
      scheduledAt: new Date("2027-01-24T02:00:00Z"),
      rulesetId: ruleset.id,
    },
    {
      name: "Cancelled",
      status: "cancelled",
      scheduledAt: new Date("2027-01-31T02:00:00Z"),
      rulesetId: ruleset.id,
    },
  ]);
}

describe("listTournaments", () => {
  it("includes the assigned ruleset's buy-in", async () => {
    const ruleset = await createRuleset();

    await createDraft({
      ...emptyDraft,
      rulesetId: ruleset.id,
    });

    const [tournament] = await listTournaments("admin");

    expect(tournament.buyInAmount).toBe(50);
  });

  it("returns an unknown buy-in for a draft without a ruleset", async () => {
    await createDraft();

    const [tournament] = await listTournaments("admin");

    expect(tournament.buyInAmount).toBeNull();
  });

  it("preserves a zero-dollar buy-in", async () => {
    const ruleset = await createRuleset();

    await db
      .update(rulesets)
      .set({
        buyInAmount: 0,
        buyInVipContribution: 0,
      })
      .where(eq(rulesets.id, ruleset.id));

    await createDraft({
      ...emptyDraft,
      rulesetId: ruleset.id,
    });

    const [tournament] = await listTournaments("admin");

    expect(tournament.buyInAmount).toBe(0);
  });

  it("preserves the cancelled tournament's original buy-in", async () => {
    await createActor();

    const ruleset = await createRuleset();

    const draft = await createDraft({
      ...emptyDraft,
      name: "Winter Tournament",
      scheduledAt: new Date("2099-01-17T02:00:00Z"),
      rulesetId: ruleset.id,
    });

    const published = await transitionTournament(
      {
        id: draft.id,
        version: draft.version,
        action: "publish",
        reason: null,
      },
      actorId,
    );

    assert(published.status === "transitioned");

    const cancelled = await transitionTournament(
      {
        id: draft.id,
        version: published.version,
        action: "cancel",
        reason: null,
      },
      actorId,
    );

    assert(cancelled.status === "transitioned");

    // The shared ruleset remains editable after cancellation.
    await db
      .update(rulesets)
      .set({ buyInAmount: 75 })
      .where(eq(rulesets.id, ruleset.id));

    const result = await listTournaments("user");

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: draft.id,
      status: "cancelled",
      buyInAmount: 50,
    });

    expect(result[0]).not.toHaveProperty("cancellationSnapshot");
  });

  it("returns an empty list when there are no tournaments", async () => {
    expect(await listTournaments("admin")).toEqual([]);
  });

  it("includes drafts for administrators", async () => {
    await createTournamentList();

    const result = await listTournaments("admin");

    expect(result).toHaveLength(4);
    expect(result.some((tournament) => tournament.status === "draft")).toBe(
      true,
    );
  });

  it.each([
    "user",
    "scorekeeper",
    "tournamentDirector",
  ] as const)("excludes drafts for %s and orders visible tournaments by schedule", async (role) => {
    await createTournamentList();

    const result = await listTournaments(role);

    expect(result.map((tournament) => tournament.name)).toEqual([
      "Upcoming",
      "Postponed",
      "Cancelled",
    ]);
  });
});

describe("findTournamentById", () => {
  it("returns null for a nonexistent tournament", async () => {
    expect(await findTournamentById(randomUUID(), "admin")).toBeNull();
  });

  it.each([
    "user",
    "scorekeeper",
    "tournamentDirector",
  ] as const)("prevents %s from retrieving a draft directly", async (role) => {
    const draft = await createDraft();

    expect(await findTournamentById(draft.id, role)).toBeNull();
  });

  it("allows players to retrieve scheduled tournaments", async () => {
    const ruleset = await createRuleset();

    const [tournament] = await db
      .insert(tournaments)
      .values({
        name: "Upcoming",
        status: "scheduled",
        scheduledAt,
        rulesetId: ruleset.id,
      })
      .returning();

    expect(await findTournamentById(tournament.id, "user")).toMatchObject({
      id: tournament.id,
      name: "Upcoming",
      status: "scheduled",
    });
  });
});

describe("createTournament", () => {
  it("creates an empty draft", async () => {
    const draft = await createDraft();

    expect(draft).toMatchObject({
      ...emptyDraft,
      status: "draft",
      version: 1,
    });
  });

  it("keeps a fully configured tournament private", async () => {
    const ruleset = await createRuleset();

    const input = {
      name: "Winter Tournament",
      description: "Bring snacks.",
      scheduledAt,
      rulesetId: ruleset.id,
    };

    const draft = await createDraft(input);

    expect(draft).toMatchObject({
      ...input,
      status: "draft",
    });

    expect(await listTournaments("user")).toEqual([]);
  });

  it("allows an active locked ruleset", async () => {
    const ruleset = await createRuleset({ locked: true });

    const draft = await createDraft({
      ...emptyDraft,
      rulesetId: ruleset.id,
    });

    expect(draft.rulesetId).toBe(ruleset.id);
  });

  it("rejects a nonexistent ruleset", async () => {
    const result = await createTournament({
      ...emptyDraft,
      rulesetId: randomUUID(),
    });

    expect(result).toEqual({ status: "ruleset-not-found" });
    expect(await listTournaments("admin")).toEqual([]);
  });

  it("rejects a retired ruleset", async () => {
    const ruleset = await createRuleset({ retired: true });

    const result = await createTournament({
      ...emptyDraft,
      rulesetId: ruleset.id,
    });

    expect(result).toEqual({ status: "ruleset-retired" });
    expect(await listTournaments("admin")).toEqual([]);
  });

  it("rejects a paid ruleset without standalone payouts", async () => {
    const ruleset = await createRuleset({ satellite: true });

    const result = await createTournament({
      ...emptyDraft,
      rulesetId: ruleset.id,
    });

    expect(result).toEqual({ status: "ruleset-ineligible" });
    expect(await listTournaments("admin")).toEqual([]);
  });

  it("does not lock the assigned ruleset", async () => {
    const ruleset = await createRuleset();

    await createDraft({
      ...emptyDraft,
      rulesetId: ruleset.id,
    });

    const [stored] = await db
      .select()
      .from(rulesets)
      .where(eq(rulesets.id, ruleset.id));

    expect(stored.lockedAt).toBeNull();
  });
});

describe("updateTournament", () => {
  it("updates editable fields and increments the version", async () => {
    const draft = await createDraft();
    const ruleset = await createRuleset();

    const changes = {
      name: "Winter Tournament",
      description: "Bring snacks.",
      scheduledAt,
      rulesetId: ruleset.id,
    };

    const result = await updateTournament(
      {
        id: draft.id,
        version: draft.version,
        ...changes,
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({
      status: "updated",
      id: draft.id,
      version: 2,
    });

    expect(await findTournamentById(draft.id, "admin")).toMatchObject({
      ...changes,
      status: "draft",
      version: 2,
    });
  });

  it("allows removing a draft's ruleset and schedule", async () => {
    const ruleset = await createRuleset();

    const draft = await createDraft({
      ...emptyDraft,
      scheduledAt,
      rulesetId: ruleset.id,
    });

    const result = await updateTournament(
      {
        ...emptyDraft,
        id: draft.id,
        version: draft.version,
        reason: null,
      },
      actorId,
    );

    expect(result.status).toBe("updated");

    expect(await findTournamentById(draft.id, "admin")).toMatchObject({
      scheduledAt: null,
      rulesetId: null,
    });
  });

  it("does not increment the version for unchanged fields", async () => {
    const draft = await createDraft({
      ...emptyDraft,
      scheduledAt,
    });

    const result = await updateTournament(
      {
        ...emptyDraft,
        id: draft.id,
        version: draft.version,
        scheduledAt: new Date(scheduledAt),
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({
      status: "unchanged",
      id: draft.id,
      version: 1,
    });
  });

  it("reports a nonexistent tournament", async () => {
    const result = await updateTournament(
      {
        ...emptyDraft,
        id: randomUUID(),
        version: 1,
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "not-found" });
  });

  it("rejects retired rulesets without changing the draft", async () => {
    const draft = await createDraft();
    const ruleset = await createRuleset({ retired: true });

    const result = await updateTournament(
      {
        ...emptyDraft,
        id: draft.id,
        version: draft.version,
        name: "Changed",
        rulesetId: ruleset.id,
        reason: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "ruleset-retired" });
    expect(await findTournamentById(draft.id, "admin")).toEqual(draft);
  });

  it("prevents concurrent edits from overwriting each other", async () => {
    const draft = await createDraft();

    const input = {
      ...emptyDraft,
      id: draft.id,
      version: draft.version,
      reason: null,
    };

    const results = await Promise.all([
      updateTournament({ ...input, name: "First" }, actorId),
      updateTournament({ ...input, name: "Second" }, actorId),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "stale",
      "updated",
    ]);

    const stored = await findTournamentById(draft.id, "admin");

    expect(stored?.version).toBe(2);
    expect(["First", "Second"]).toContain(stored?.name);
  });

  it("does not record private draft creation or edits in history", async () => {
    const draft = await createDraft();

    await updateTournament(
      {
        ...emptyDraft,
        id: draft.id,
        version: draft.version,
        name: "Updated",
        reason: null,
      },
      actorId,
    );

    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("allows tentative past dates without confirmation", async () => {
    const draft = await createDraft();

    const result = await updateTournament(
      {
        ...emptyDraft,
        id: draft.id,
        version: draft.version,
        scheduledAt: new Date("2020-01-01T18:00:00Z"),
        reason: null,
      },
      actorId,
    );

    expect(result.status).toBe("updated");
  });
});

async function createPublishedTournament(
  status: "scheduled" | "postponed" | "cancelled" = "scheduled",
) {
  const ruleset = await createRuleset();

  const [tournament] = await db
    .insert(tournaments)
    .values({
      name: "Winter Tournament",
      status,
      scheduledAt,
      rulesetId: ruleset.id,
    })
    .returning();

  return {
    id: tournament.id,
    version: tournament.version,
    name: tournament.name,
    description: tournament.description,
    scheduledAt,
    rulesetId: ruleset.id,
    reason: null,
  };
}

describe("published tournament editing", () => {
  it.each([
    "scheduled",
    "postponed",
  ] as const)("records configuration changes to a %s tournament", async (status) => {
    await createActor();
    const tournament = await createPublishedTournament(status);

    const result = await updateTournament(
      {
        ...tournament,
        name: "Updated Tournament",
        reason: "New event name",
        confirmation: {
          rulesetId: tournament.rulesetId,
          rulesetVersion: 1,
          inPast: false,
          sameDay: false,
        },
      },
      actorId,
    );

    expect(result).toEqual({
      status: "updated",
      id: tournament.id,
      version: 2,
    });

    const history = await db.select().from(tournamentHistory);

    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      tournamentId: tournament.id,
      actorId,
      action: "updated",
      reason: "New event name",
      snapshot: {
        schemaVersion: 1,
        name: "Updated Tournament",
        scheduledAt: scheduledAt.toISOString(),
        ruleset: {
          buyIn: {
            amount: 50,
            chips: 10000,
          },
        },
      },
    });
  });

  it("records the replacement ruleset in history", async () => {
    await createActor();
    const tournament = await createPublishedTournament();
    const replacement = await createRuleset();

    const result = await updateTournament(
      {
        ...tournament,
        rulesetId: replacement.id,
        confirmation: {
          rulesetId: replacement.id,
          rulesetVersion: 1,
          inPast: false,
          sameDay: false,
        },
      },
      actorId,
    );

    expect(result.status).toBe("updated");

    const [entry] = await db.select().from(tournamentHistory);

    expect(entry.snapshot).toMatchObject({
      ruleset: {
        name: replacement.name,
      },
    });
  });

  it("prevents editing a cancelled tournament", async () => {
    const tournament = await createPublishedTournament("cancelled");

    const result = await updateTournament(
      {
        ...tournament,
        name: "Changed",
      },
      actorId,
    );

    expect(result).toEqual({ status: "invalid-status" });
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("prevents removing a published tournament's ruleset", async () => {
    const tournament = await createPublishedTournament();

    const result = await updateTournament(
      {
        ...tournament,
        rulesetId: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "incomplete" });
  });

  it("prevents clearing a published tournament's schedule", async () => {
    const tournament = await createPublishedTournament();

    const result = await updateTournament(
      {
        ...tournament,
        scheduledAt: null,
      },
      actorId,
    );

    expect(result).toEqual({ status: "incomplete" });
  });

  it("requires explicit rescheduling for postponed tournaments", async () => {
    const tournament = await createPublishedTournament("postponed");

    const result = await updateTournament(
      {
        ...tournament,
        scheduledAt: new Date("2035-02-01T18:00:00Z"),
        confirmation: {
          rulesetId: tournament.rulesetId,
          rulesetVersion: 1,
          inPast: false,
          sameDay: false,
        },
      },
      actorId,
    );

    expect(result).toEqual({ status: "reschedule-required" });
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("does not record unchanged configurations", async () => {
    const tournament = await createPublishedTournament();

    const result = await updateTournament(tournament, actorId);

    expect(result.status).toBe("unchanged");
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("requires confirmation before scheduling in the past", async () => {
    await createActor();
    const tournament = await createPublishedTournament();

    const changes = {
      ...tournament,
      scheduledAt: new Date("2020-01-01T18:00:00Z"),
    };

    const warning = await updateTournament(changes, actorId);

    assert(warning.status === "confirmation-required");

    expect(warning).toMatchObject({
      status: "confirmation-required",
      warnings: {
        inPast: true,
        sameDay: false,
      },
    });

    expect(await db.select().from(tournamentHistory)).toEqual([]);

    const result = await updateTournament(
      { ...changes, confirmation: warning.confirmation },
      actorId,
    );

    expect(result.status).toBe("updated");
    expect(await db.select().from(tournamentHistory)).toHaveLength(1);
  });

  it("requires confirmation for another tournament on the same day", async () => {
    await createActor();
    const tournament = await createPublishedTournament();

    const conflictingDate = new Date("2099-01-17T02:00:00Z");

    await db.insert(tournaments).values({
      status: "scheduled",
      rulesetId: tournament.rulesetId,
      scheduledAt: conflictingDate,
    });

    const changes = {
      ...tournament,
      scheduledAt: new Date("2099-01-17T04:00:00Z"),
    };

    const warning = await updateTournament(changes, actorId);

    assert(warning.status === "confirmation-required");

    expect(warning).toMatchObject({
      status: "confirmation-required",
      warnings: {
        inPast: false,
        sameDay: true,
      },
    });

    const result = await updateTournament(
      { ...changes, confirmation: warning.confirmation },
      actorId,
    );

    expect(result.status).toBe("updated");
  });

  it("ignores the tournament's own schedule when checking conflicts", async () => {
    await createActor();

    const tournament = await createPublishedTournament();

    await db
      .update(tournaments)
      .set({ scheduledAt: new Date("2099-01-17T02:00:00Z") })
      .where(eq(tournaments.id, tournament.id));

    const result = await updateTournament(
      {
        ...tournament,
        scheduledAt: new Date("2099-01-17T04:00:00Z"),
      },
      actorId,
    );

    assert(result.status === "confirmation-required");

    expect(result.warnings).toEqual({
      inPast: false,
      sameDay: false,
    });
  });

  it("does not repeat scheduling warnings for unrelated edits", async () => {
    await createActor();
    const tournament = await createPublishedTournament();

    const pastDate = new Date("2020-01-01T18:00:00Z");

    await db
      .update(tournaments)
      .set({ scheduledAt: pastDate })
      .where(eq(tournaments.id, tournament.id));

    const result = await updateTournament(
      {
        ...tournament,
        scheduledAt: pastDate,
        description: "Updated announcement",
      },
      actorId,
    );

    assert(result.status === "confirmation-required");

    expect(result.warnings).toEqual({
      inPast: false,
      sameDay: false,
    });
  });

  it("rejects stale published edits without recording history", async () => {
    const tournament = await createPublishedTournament();

    const result = await updateTournament(
      {
        ...tournament,
        version: tournament.version + 1,
        name: "Changed",
      },
      actorId,
    );

    expect(result).toEqual({ status: "stale" });
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("preserves the tournament when history recording fails", async () => {
    const tournament = await createPublishedTournament();

    // A nonexistent actor violates the history foreign key.
    await expect(
      updateTournament(
        {
          ...tournament,
          name: "Changed",
          confirmation: {
            rulesetId: tournament.rulesetId,
            rulesetVersion: 1,
            inPast: false,
            sameDay: false,
          },
        },
        "nonexistent-user",
      ),
    ).rejects.toThrow();

    const stored = await findTournamentById(tournament.id, "admin");

    expect(stored).toMatchObject({
      name: tournament.name,
      version: tournament.version,
    });

    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });
});

describe("listEligibleRulesets", () => {
  it("returns an empty list when no rulesets exist", async () => {
    expect(await listEligibleRulesets()).toEqual([]);
  });

  it("includes active unlocked rulesets", async () => {
    const ruleset = await createRuleset();

    const result = await listEligibleRulesets();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(ruleset.id);
  });

  it("includes active locked rulesets", async () => {
    const ruleset = await createRuleset({ locked: true });

    const result = await listEligibleRulesets();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(ruleset.id);
  });

  it("excludes retired rulesets regardless of lock status", async () => {
    await createRuleset({ retired: true });
    await createRuleset({ retired: true, locked: true });

    expect(await listEligibleRulesets()).toEqual([]);
  });

  it("excludes paid rulesets without standalone payouts", async () => {
    await createRuleset({ satellite: true });

    expect(await listEligibleRulesets()).toEqual([]);
  });

  it("includes free tournaments without payout tiers", async () => {
    const ruleset = await createRuleset({ satellite: true });

    await db
      .update(rulesets)
      .set({
        buyInAmount: 0,
        buyInVipContribution: 0,
      })
      .where(eq(rulesets.id, ruleset.id));

    const result = await listEligibleRulesets();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(ruleset.id);
    expect(result[0].ruleset.buyIn.amount).toBe(0);
    expect(result[0].ruleset.payoutTiers).toEqual([]);
  });

  it("excludes free entry with paid rebuys and no payout tiers", async () => {
    const ruleset = await createRuleset({ satellite: true });

    await db
      .update(rulesets)
      .set({
        buyInAmount: 0,
        buyInVipContribution: 0,
        rebuyLimit: 1,
      })
      .where(eq(rulesets.id, ruleset.id));

    await db.insert(rebuyOptions).values({
      rulesetId: ruleset.id,
      name: "Standard",
      amount: 25,
      vipContribution: 25,
      chips: 10000,
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: true,
    });

    expect(await listEligibleRulesets()).toEqual([]);
  });

  it("excludes free entry with paid add-ons and no payout tiers", async () => {
    const ruleset = await createRuleset({ satellite: true });

    await db
      .update(rulesets)
      .set({
        buyInAmount: 0,
        buyInVipContribution: 0,
      })
      .where(eq(rulesets.id, ruleset.id));

    await db.insert(addOnOptions).values({
      rulesetId: ruleset.id,
      name: "Extra chips",
      amount: 20,
      vipContribution: 20,
      chips: 5000,
    });

    expect(await listEligibleRulesets()).toEqual([]);
  });

  it("orders eligible rulesets alphabetically regardless of capitalization", async () => {
    const first = await createRuleset();
    const second = await createRuleset();
    const third = await createRuleset();

    await db
      .update(rulesets)
      .set({ name: "Zebra" })
      .where(eq(rulesets.id, first.id));

    await db
      .update(rulesets)
      .set({ name: "alpha" })
      .where(eq(rulesets.id, second.id));

    await db
      .update(rulesets)
      .set({ name: "Bravo" })
      .where(eq(rulesets.id, third.id));

    const result = await listEligibleRulesets();

    expect(result.map(({ ruleset }) => ruleset.name)).toEqual([
      "alpha",
      "Bravo",
      "Zebra",
    ]);
  });

  it("returns the effective standalone configuration for previews", async () => {
    const ruleset = await createRuleset();

    await db
      .update(rulesets)
      .set({ rebuyLimit: 1 })
      .where(eq(rulesets.id, ruleset.id));

    await db.insert(rebuyOptions).values({
      rulesetId: ruleset.id,
      name: "Standard",
      amount: 40,
      vipContribution: 10,
      chips: 10000,
      countsTowardTournamentLimit: true,
      countsTowardSeasonLimit: true,
    });

    await db.insert(addOnOptions).values({
      rulesetId: ruleset.id,
      name: "Extra chips",
      amount: 20,
      vipContribution: 5,
      chips: 5000,
    });

    const result = await listEligibleRulesets();

    expect(result).toEqual([
      {
        id: ruleset.id,
        ruleset: {
          name: ruleset.name,
          description: null,
          playerLimits: {
            min: 8,
            cap: 20,
            waitlist: 0,
          },
          buyIn: {
            amount: 50,
            chips: 10000,
          },
          rebuys: {
            limit: 1,
            options: [
              {
                name: "Standard",
                description: null,
                amount: 40,
                chips: 10000,
                countsToward: {
                  tournament: true,
                },
              },
            ],
          },
          addOns: [
            {
              name: "Extra chips",
              description: null,
              amount: 20,
              chips: 5000,
            },
          ],
          bonuses: [],
          payoutTiers: [
            {
              minPlayers: 8,
              basisPoints: [6000, 4000],
            },
          ],
        },
      },
    ]);
  });
});

describe("published tournament change review", () => {
  it.each([
    "scheduled",
    "postponed",
  ] as const)("requires review before editing a %s tournament", async (status) => {
    const tournament = await createPublishedTournament(status);

    const result = await updateTournament(
      {
        ...tournament,
        name: "Spring Tournament",
        description: "Doors open at 5 PM.",
      },
      actorId,
    );

    assert(result.status === "confirmation-required");

    expect(result.changes).toEqual([
      {
        label: "Tournament name",
        previous: "Winter Tournament",
        current: "Spring Tournament",
      },
      {
        label: "Tournament description",
        previous: null,
        current: "Doors open at 5 PM.",
      },
    ]);

    expect(result.warnings).toEqual({
      inPast: false,
      sameDay: false,
    });

    const stored = await findTournamentById(tournament.id, "admin");

    expect(stored).toMatchObject({
      name: "Winter Tournament",
      description: null,
      version: 1,
    });

    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("applies reviewed changes with a player-visible reason", async () => {
    await createActor();

    const tournament = await createPublishedTournament();

    const changes = {
      ...tournament,
      name: "Spring Tournament",
    };

    const review = await updateTournament(changes, actorId);

    assert(review.status === "confirmation-required");

    const result = await updateTournament(
      {
        ...changes,
        confirmation: review.confirmation,
        reason: "Updated event name",
      },
      actorId,
    );

    expect(result).toEqual({
      status: "updated",
      id: tournament.id,
      version: 2,
    });

    const history = await db.select().from(tournamentHistory);

    expect(history).toHaveLength(1);

    expect(history[0]).toMatchObject({
      action: "updated",
      actorId,
      reason: "Updated event name",
      snapshot: {
        name: "Spring Tournament",
      },
    });
  });

  it("previews the effects of replacing the assigned ruleset", async () => {
    const tournament = await createPublishedTournament();
    const replacement = await createRuleset();

    await db
      .update(rulesets)
      .set({
        name: "Premium Rules",
        buyInAmount: 75,
        playerCapacity: 30,
      })
      .where(eq(rulesets.id, replacement.id));

    const result = await updateTournament(
      {
        ...tournament,
        rulesetId: replacement.id,
      },
      actorId,
    );

    assert(result.status === "confirmation-required");

    expect(result.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Ruleset",
          current: "Premium Rules",
        }),
        {
          label: "Buy-in",
          previous: "$50",
          current: "$75",
        },
        {
          label: "Player capacity",
          previous: "20",
          current: "30",
        },
      ]),
    );

    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("requires another review if the replacement ruleset changes", async () => {
    const tournament = await createPublishedTournament();
    const replacement = await createRuleset();

    const changes = {
      ...tournament,
      rulesetId: replacement.id,
    };

    const review = await updateTournament(changes, actorId);

    assert(review.status === "confirmation-required");

    await db
      .update(rulesets)
      .set({
        buyInAmount: 75,
        version: 2,
      })
      .where(eq(rulesets.id, replacement.id));

    const result = await updateTournament(
      {
        ...changes,
        confirmation: review.confirmation,
      },
      actorId,
    );

    assert(result.status === "confirmation-required");

    expect(result.changes).toContainEqual({
      label: "Buy-in",
      previous: "$50",
      current: "$75",
    });

    expect(result.confirmation.rulesetVersion).toBe(2);
    expect(await db.select().from(tournamentHistory)).toEqual([]);

    const stored = await findTournamentById(tournament.id, "admin");

    expect(stored?.rulesetId).toBe(tournament.rulesetId);
    expect(stored?.version).toBe(1);
  });

  it("includes schedule changes and warnings in the same review", async () => {
    const tournament = await createPublishedTournament();

    const result = await updateTournament(
      {
        ...tournament,
        name: "Earlier Tournament",
        scheduledAt: new Date("2020-01-01T18:00:00Z"),
      },
      actorId,
    );

    assert(result.status === "confirmation-required");

    expect(result.warnings.inPast).toBe(true);

    expect(result.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Scheduled time",
        }),
        expect.objectContaining({
          label: "Tournament name",
          current: "Earlier Tournament",
        }),
      ]),
    );

    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("requires another review for a newly conflicting schedule", async () => {
    const tournament = await createPublishedTournament();

    const changes = {
      ...tournament,
      scheduledAt: new Date("2099-03-15T02:00:00Z"),
    };

    const review = await updateTournament(changes, actorId);

    assert(review.status === "confirmation-required");

    expect(review.warnings.sameDay).toBe(false);

    await db.insert(tournaments).values({
      status: "scheduled",
      scheduledAt: changes.scheduledAt,
      rulesetId: tournament.rulesetId,
    });

    const result = await updateTournament(
      {
        ...changes,
        confirmation: review.confirmation,
      },
      actorId,
    );

    assert(result.status === "confirmation-required");

    expect(result.warnings.sameDay).toBe(true);
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });
});
