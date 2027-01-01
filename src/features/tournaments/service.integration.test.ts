import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { assert, describe, expect, it } from "vitest";
import { db } from "#/db/index.server";
import {
  payoutTiers,
  rulesets,
  tournamentHistory,
  tournaments,
} from "#/db/schema";
import type { CreateTournamentInput } from "./schemas";
import {
  createTournament,
  findTournamentById,
  listTournaments,
  updateTournamentDraft,
} from "./service.server";

const emptyDraft: CreateTournamentInput = {
  name: null,
  description: null,
  scheduledAt: null,
  rulesetId: null,
};

const scheduledAt = new Date("2027-01-17T02:00:00Z");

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

describe("updateTournamentDraft", () => {
  it("updates editable fields and increments the version", async () => {
    const draft = await createDraft();
    const ruleset = await createRuleset();

    const changes = {
      name: "Winter Tournament",
      description: "Bring snacks.",
      scheduledAt,
      rulesetId: ruleset.id,
    };

    const result = await updateTournamentDraft({
      id: draft.id,
      version: draft.version,
      ...changes,
      reason: null,
    });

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

  it("allows removing an assigned ruleset and schedule", async () => {
    const ruleset = await createRuleset();

    const draft = await createDraft({
      ...emptyDraft,
      scheduledAt,
      rulesetId: ruleset.id,
    });

    const result = await updateTournamentDraft({
      ...emptyDraft,
      id: draft.id,
      version: draft.version,
      reason: null,
    });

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

    const result = await updateTournamentDraft({
      ...emptyDraft,
      id: draft.id,
      version: draft.version,
      scheduledAt: new Date(scheduledAt),
      reason: null,
    });

    expect(result).toEqual({
      status: "unchanged",
      id: draft.id,
      version: 1,
    });
  });

  it("reports a nonexistent tournament", async () => {
    const result = await updateTournamentDraft({
      ...emptyDraft,
      id: randomUUID(),
      version: 1,
      reason: null,
    });

    expect(result).toEqual({ status: "not-found" });
  });

  it("rejects assignment of a retired ruleset without changing the draft", async () => {
    const draft = await createDraft();
    const ruleset = await createRuleset({ retired: true });

    const result = await updateTournamentDraft({
      ...emptyDraft,
      id: draft.id,
      version: draft.version,
      name: "Changed",
      rulesetId: ruleset.id,
      reason: null,
    });

    expect(result).toEqual({ status: "ruleset-retired" });
    expect(await findTournamentById(draft.id, "admin")).toEqual(draft);
  });

  it.each([
    "scheduled",
    "postponed",
    "cancelled",
  ] as const)("prevents draft editing of a %s tournament", async (status) => {
    const ruleset = await createRuleset();

    const [tournament] = await db
      .insert(tournaments)
      .values({
        status,
        scheduledAt,
        rulesetId: ruleset.id,
      })
      .returning();

    const result = await updateTournamentDraft({
      ...emptyDraft,
      id: tournament.id,
      version: tournament.version,
      reason: null,
    });

    expect(result).toEqual({ status: "invalid-status" });

    expect(await findTournamentById(tournament.id, "admin")).toEqual(
      tournament,
    );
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
      updateTournamentDraft({ ...input, name: "First" }),
      updateTournamentDraft({ ...input, name: "Second" }),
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

    await updateTournamentDraft({
      ...emptyDraft,
      id: draft.id,
      version: draft.version,
      name: "Updated",
      reason: null,
    });

    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });
});
