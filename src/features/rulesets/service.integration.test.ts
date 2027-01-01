import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { assert, describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { rulesets, tournamentHistory, tournaments } from "#/db/schema";
import { transitionTournament } from "#/features/tournaments/lifecycle.server";
import {
  type RulesetInput,
  rulesetSchema,
  type UpdateRulesetInput,
} from "./schemas";
import {
  createRuleset,
  deleteRuleset,
  findRulesetById,
  listRulesets,
  updateRuleset as saveRuleset,
  setRulesetRetired,
} from "./service.server";

const actorId = "test-admin";

// Existing ruleset tests don't need an authenticated database record
// unless the operation creates tournament history.
function updateRuleset(input: UpdateRulesetInput) {
  return saveRuleset(input, actorId);
}

const purchase = {
  description: null,
  amount: 40,
  vipContribution: 5,
  chips: 10000,
};

const regularRuleset: RulesetInput = {
  name: "Regular",
  description: "Regular season tournament",

  playerLimits: {
    min: 8,
    cap: 20,
    waitlist: 0,
  },

  buyIn: {
    amount: 50,
    vipContribution: 5,
    chips: 10000,
  },

  rebuys: {
    limit: 1,
    options: [
      {
        ...purchase,
        name: "Standard",
        countsToward: {
          tournament: true,
          season: true,
        },
      },
      {
        ...purchase,
        name: "J-buy",
        countsToward: {
          tournament: true,
          season: false,
        },
      },
    ],
  },

  addOns: [
    { ...purchase, name: "Small" },
    { ...purchase, name: "Large" },
  ],

  bonuses: [
    { name: "High Hand", chips: 1000 },
    { name: "Early Arrival", chips: 500 },
  ],

  payoutTiers: [
    { minPlayers: 16, basisPoints: [5000, 3000, 2000] },
    { minPlayers: 8, basisPoints: [6000, 4000] },
  ],
};

describe("listRulesets", () => {
  it("returns an empty list when no rulesets exist", async () => {
    expect(await listRulesets()).toEqual([]);
  });

  it("lists available rulesets before retired rulesets, alphabetically within each group", async () => {
    const retiredAt = new Date();

    const baseRuleset = {
      minimumPlayers: 8,
      playerCapacity: 20,
      waitlistCapacity: 0,
      buyInAmount: 50,
      buyInVipContribution: 5,
      buyInChips: 10000,
      rebuyLimit: 0,
    };

    await db.insert(rulesets).values([
      { ...baseRuleset, name: "Winter" },
      { ...baseRuleset, name: "Summer", retiredAt },
      { ...baseRuleset, name: "autumn" },
      { ...baseRuleset, name: "spring", retiredAt },
    ]);

    const result = await listRulesets();

    expect(result.map((ruleset) => ruleset.name)).toEqual([
      "autumn",
      "Winter",
      "spring",
      "Summer",
    ]);

    expect(result[0].buyIn).toEqual({ amount: 50 });
  });
});

describe("findRulesetById", () => {
  it("returns null for a nonexistent ruleset", async () => {
    expect(await findRulesetById(randomUUID())).toBeNull();
  });
});

describe("createRuleset", () => {
  it("creates a ruleset without options or payout tiers", async () => {
    const input: RulesetInput = {
      name: "Freeroll",
      description: null,
      playerLimits: {
        min: 8,
        cap: 20,
        waitlist: 0,
      },
      buyIn: {
        amount: 0,
        vipContribution: 0,
        chips: 10000,
      },
      rebuys: {
        limit: 0,
        options: [],
      },
      addOns: [],
      bonuses: [],
      payoutTiers: [],
    };

    const created = await createRuleset(input);

    assert(created.status === "created");

    expect(await findRulesetById(created.id)).toMatchObject({
      ...input,
      id: created.id,
      version: 1,
      lockedAt: null,
      retiredAt: null,
    });
  });

  it("creates a complete ruleset and retrieves its ordered collections", async () => {
    const created = await createRuleset(regularRuleset);

    assert(created.status === "created");

    const result = rulesetSchema.parse(await findRulesetById(created.id));

    expect(result).toMatchObject({
      ...regularRuleset,
      id: created.id,
      lockedAt: null,
      retiredAt: null,
      rebuys: {
        limit: regularRuleset.rebuys.limit,
        options: [
          regularRuleset.rebuys.options[1],
          regularRuleset.rebuys.options[0],
        ],
      },
      addOns: [regularRuleset.addOns[1], regularRuleset.addOns[0]],
      bonuses: [regularRuleset.bonuses[1], regularRuleset.bonuses[0]],
      payoutTiers: [
        regularRuleset.payoutTiers[1],
        regularRuleset.payoutTiers[0],
      ],
    });
  });

  it("returns name-taken for a case-insensitive duplicate name", async () => {
    await createRuleset(regularRuleset);

    const result = await createRuleset({
      ...regularRuleset,
      name: "REGULAR",
    });

    expect(result).toEqual({ status: "name-taken" });
    expect(await listRulesets()).toHaveLength(1);
  });

  it("creates only one complete ruleset when two administrators submit the same name", async () => {
    const results = await Promise.all([
      createRuleset(regularRuleset),
      createRuleset({ ...regularRuleset, name: "REGULAR" }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "created",
      "name-taken",
    ]);

    const winner = results.find((result) => result.status === "created");

    assert(winner?.status === "created");

    expect(await listRulesets()).toHaveLength(1);

    const stored = rulesetSchema.parse(await findRulesetById(winner.id));

    expect(stored.rebuys.options).toHaveLength(2);
    expect(stored.addOns).toHaveLength(2);
    expect(stored.bonuses).toHaveLength(2);
    expect(stored.payoutTiers).toHaveLength(2);
  });

  it("keeps identically named options and distinct limits isolated across rulesets", async () => {
    const first = await createRuleset(regularRuleset);
    const second = await createRuleset({
      ...regularRuleset,
      name: "Special",
      rebuys: { ...regularRuleset.rebuys, limit: null },
      bonuses: [{ name: "High Hand", chips: 2500 }],
    });

    assert(first.status === "created" && second.status === "created");

    const regular = rulesetSchema.parse(await findRulesetById(first.id));
    const special = rulesetSchema.parse(await findRulesetById(second.id));

    expect(regular.rebuys.limit).toBe(1);
    expect(special.rebuys.limit).toBeNull();

    expect(regular.bonuses).toContainEqual(
      expect.objectContaining({ name: "High Hand", chips: 1000 }),
    );

    expect(special.bonuses).toEqual([
      expect.objectContaining({ name: "High Hand", chips: 2500 }),
    ]);
  });

  it("does not mistake duplicate option names for a duplicate ruleset name", async () => {
    await expect(
      createRuleset({
        ...regularRuleset,
        bonuses: [
          { name: "High Hand", chips: 1000 },
          { name: "High Hand", chips: 500 },
        ],
      }),
    ).rejects.toMatchObject({
      cause: {
        code: "23505",
        constraint: "bonus_options_ruleset_id_name_lower_unique",
      },
    });
  });

  it("rolls back the entire ruleset when a child insertion fails", async () => {
    // Invalid payouts fail after the other collections have been inserted.
    await expect(
      createRuleset({
        ...regularRuleset,
        payoutTiers: [{ minPlayers: 8, basisPoints: [6000, 3000] }],
      }),
    ).rejects.toMatchObject({
      cause: {
        code: "23514",
        constraint: "payout_tiers_total",
      },
    });

    expect(await db.select().from(rulesets)).toHaveLength(0);
  });
});

describe("updateRuleset", () => {
  async function setup() {
    const result = await createRuleset(regularRuleset);

    assert(result.status === "created");

    const original = rulesetSchema.parse(await findRulesetById(result.id));

    const input = {
      ...regularRuleset,
      id: result.id,
      version: original.version,
    };

    return { original, input };
  }

  it("replaces all collections and advances the version once", async () => {
    const { input } = await setup();

    const next = {
      ...input,
      name: "Final",
      rebuys: { limit: 0, options: [] },
      addOns: [{ ...purchase, name: "Extra" }],
      bonuses: [],
      payoutTiers: [{ minPlayers: 8, basisPoints: [10000] }],
    };

    expect(await updateRuleset(next)).toEqual({
      status: "updated",
      id: input.id,
      version: 2,
    });

    expect(await findRulesetById(input.id)).toMatchObject({
      ...next,
      version: 2,
    });
  });

  it("preserves timestamps and child IDs when only collection order differs", async () => {
    const { original, input } = await setup();

    // The fixture lists the higher attendance tier first. Reads sort tiers.
    expect(await updateRuleset(input)).toEqual({
      status: "unchanged",
      id: input.id,
      version: 1,
    });

    expect(await findRulesetById(input.id)).toEqual(original);
  });

  it("treats finishing order as meaningful and rejects a stale retry", async () => {
    const { input } = await setup();

    const changed = {
      ...input,
      payoutTiers: input.payoutTiers.map((tier) => ({
        ...tier,
        basisPoints: [...tier.basisPoints].reverse(),
      })),
    };

    expect(await updateRuleset(changed)).toMatchObject({
      status: "updated",
      version: 2,
    });

    const saved = rulesetSchema.parse(await findRulesetById(input.id));

    expect(saved.payoutTiers[0].basisPoints).toEqual([4000, 6000]);

    expect(await updateRuleset(changed)).toEqual({ status: "stale" });
    expect(await updateRuleset(input)).toEqual({ status: "stale" });

    expect(await findRulesetById(input.id)).toEqual(saved);
  });

  it("allows only one concurrent save and keeps its parent and children together", async () => {
    const { input } = await setup();

    const drafts = ["Alpha", "Beta"].map((name) => ({
      ...input,
      name,
      bonuses: [{ name, chips: 500 }],
    }));

    const results = await Promise.all(drafts.map(updateRuleset));

    expect(results.map((result) => result.status).sort()).toEqual([
      "stale",
      "updated",
    ]);

    const winner =
      drafts[results.findIndex((result) => result.status === "updated")];

    expect(await findRulesetById(input.id)).toMatchObject({
      name: winner.name,
      bonuses: winner.bonuses,
      version: 2,
    });
  });

  it("reports a deleted ruleset", async () => {
    expect(
      await updateRuleset({
        ...regularRuleset,
        id: randomUUID(),
        version: 1,
      }),
    ).toEqual({ status: "not-found" });
  });

  it.each([
    "locked",
    "retired",
  ] as const)("rejects edits after a ruleset becomes %s", async (status) => {
    const { input } = await setup();

    await db
      .update(rulesets)
      .set(
        status === "locked"
          ? { lockedAt: new Date() }
          : { retiredAt: new Date() },
      )
      .where(eq(rulesets.id, input.id));

    const before = await findRulesetById(input.id);

    expect(await updateRuleset({ ...input, name: "Changed" })).toEqual({
      status,
    });

    expect(await findRulesetById(input.id)).toEqual(before);
  });

  it("leaves both rulesets intact after a name conflict", async () => {
    const { original, input } = await setup();

    const other = await createRuleset({
      ...regularRuleset,
      name: "Special",
    });

    assert(other.status === "created");

    const before = await findRulesetById(other.id);

    expect(
      await updateRuleset({ ...input, name: "SPECIAL", bonuses: [] }),
    ).toEqual({ status: "name-taken" });

    expect(await findRulesetById(input.id)).toEqual(original);
    expect(await findRulesetById(other.id)).toEqual(before);
  });

  it("rolls back the version, parent and original children after a late failure", async () => {
    const { original, input } = await setup();

    await expect(
      updateRuleset({
        ...input,
        name: "Changed",
        bonuses: [],
        payoutTiers: [{ minPlayers: 8, basisPoints: [6000, 3000] }],
      }),
    ).rejects.toMatchObject({
      cause: {
        code: "23514",
        constraint: "payout_tiers_total",
      },
    });

    expect(await findRulesetById(input.id)).toEqual(original);
  });

  it("updates parent properties while preserving the existing configuration", async () => {
    const { original, input } = await setup();

    const next = {
      ...input,
      name: "Friday Night",
      description: "Friday night tournament",
      playerLimits: {
        ...input.playerLimits,
        cap: 30,
        waitlist: 5,
      },
    };

    expect(await updateRuleset(next)).toEqual({
      status: "updated",
      id: input.id,
      version: 2,
    });

    const saved = rulesetSchema.parse(await findRulesetById(input.id));

    expect(saved).toMatchObject({
      name: next.name,
      description: next.description,
      playerLimits: next.playerLimits,
      buyIn: original.buyIn,
      version: 2,
    });

    expect(saved.rebuys.options).toMatchObject([
      input.rebuys.options[1],
      input.rebuys.options[0],
    ]);

    expect(saved.addOns).toMatchObject([input.addOns[1], input.addOns[0]]);

    expect(saved.bonuses).toMatchObject([input.bonuses[1], input.bonuses[0]]);

    expect(saved.payoutTiers).toMatchObject([
      input.payoutTiers[1],
      input.payoutTiers[0],
    ]);
  });

  it("leaves unrelated rulesets and their child records untouched", async () => {
    const { input } = await setup();

    const other = await createRuleset({
      ...regularRuleset,
      name: "Other Rules",
    });

    assert(other.status === "created");

    const before = rulesetSchema.parse(await findRulesetById(other.id));

    const result = await updateRuleset({
      ...input,
      rebuys: {
        limit: 0,
        options: [],
      },
      addOns: [],
      bonuses: [],
      payoutTiers: [
        {
          minPlayers: 8,
          basisPoints: [10000],
        },
      ],
    });

    expect(result.status).toBe("updated");

    expect(await findRulesetById(other.id)).toEqual(before);
  });

  it("switches between limited and unlimited rebuys", async () => {
    const { input } = await setup();

    const unlimited = await updateRuleset({
      ...input,
      rebuys: {
        ...input.rebuys,
        limit: null,
      },
    });

    assert(unlimited.status === "updated");

    const first = rulesetSchema.parse(await findRulesetById(input.id));

    expect(first.rebuys.limit).toBeNull();
    expect(first.version).toBe(2);

    const limited = await updateRuleset({
      ...input,
      version: unlimited.version,
      rebuys: {
        ...input.rebuys,
        limit: 3,
      },
    });

    assert(limited.status === "updated");

    const second = rulesetSchema.parse(await findRulesetById(input.id));

    expect(second.rebuys.limit).toBe(3);
    expect(second.version).toBe(3);
  });
});

describe("setRulesetRetired", () => {
  async function setup() {
    const result = await createRuleset(regularRuleset);

    assert(result.status === "created");

    return rulesetSchema.parse(await findRulesetById(result.id));
  }

  it("retires and restores a ruleset without changing its configuration", async () => {
    const original = await setup();
    const { id } = original;

    expect(await setRulesetRetired({ id, retired: true })).toEqual({
      status: "retired",
    });

    const retired = rulesetSchema.parse(await findRulesetById(id));

    expect(retired).toEqual({
      ...original,
      retiredAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });

    expect(await setRulesetRetired({ id, retired: false })).toEqual({
      status: "restored",
    });

    const restored = rulesetSchema.parse(await findRulesetById(id));

    expect(restored).toEqual({
      ...original,
      updatedAt: expect.any(Date),
    });
  });

  it("preserves the permanent lock through retirement and restoration", async () => {
    const { id } = await setup();
    const lockedAt = new Date();

    await db.update(rulesets).set({ lockedAt }).where(eq(rulesets.id, id));

    const original = rulesetSchema.parse(await findRulesetById(id));

    expect(await setRulesetRetired({ id, retired: true })).toEqual({
      status: "retired",
    });

    expect(await findRulesetById(id)).toEqual({
      ...original,
      retiredAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });

    expect(await setRulesetRetired({ id, retired: false })).toEqual({
      status: "restored",
    });

    expect(await findRulesetById(id)).toEqual({
      ...original,
      updatedAt: expect.any(Date),
    });
  });

  it("preserves the original retirement timestamp on repeated requests", async () => {
    const { id } = await setup();

    await setRulesetRetired({ id, retired: true });

    const before = await findRulesetById(id);

    expect(await setRulesetRetired({ id, retired: true })).toEqual({
      status: "unchanged",
    });

    expect(await findRulesetById(id)).toEqual(before);
  });

  it("leaves an active ruleset untouched when restoration is requested", async () => {
    const original = await setup();

    expect(
      await setRulesetRetired({
        id: original.id,
        retired: false,
      }),
    ).toEqual({ status: "unchanged" });

    expect(await findRulesetById(original.id)).toEqual(original);
  });

  it.each([
    true,
    false,
  ])("reports a missing ruleset when retired is %s", async (retired) => {
    expect(
      await setRulesetRetired({
        id: randomUUID(),
        retired,
      }),
    ).toEqual({ status: "not-found" });
  });

  it("applies concurrent retirement requests only once", async () => {
    const { id } = await setup();

    const results = await Promise.all([
      setRulesetRetired({ id, retired: true }),
      setRulesetRetired({ id, retired: true }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "retired",
      "unchanged",
    ]);

    const stored = rulesetSchema.parse(await findRulesetById(id));

    expect(stored.retiredAt).toBeInstanceOf(Date);
    expect(stored.version).toBe(1);
  });

  it("allows editing again after restoring an unlocked ruleset", async () => {
    const { id, version } = await setup();

    await setRulesetRetired({ id, retired: true });
    await setRulesetRetired({ id, retired: false });

    const result = await updateRuleset({
      ...regularRuleset,
      id,
      version,
      name: "Updated rules",
    });

    expect(result).toEqual({
      status: "updated",
      id,
      version: 2,
    });
  });
});

describe("deleteRuleset", () => {
  async function setup() {
    const result = await createRuleset(regularRuleset);

    assert(result.status === "created");

    return rulesetSchema.parse(await findRulesetById(result.id));
  }

  it("deletes an unused ruleset", async () => {
    const { id, version } = await setup();

    expect(await deleteRuleset({ id, version })).toEqual({
      status: "deleted",
    });

    expect(await findRulesetById(id)).toBeNull();
    expect(await listRulesets()).toEqual([]);
  });

  it("allows deletion of an unused retired ruleset", async () => {
    const { id, version } = await setup();

    await setRulesetRetired({ id, retired: true });

    expect(await deleteRuleset({ id, version })).toEqual({
      status: "deleted",
    });

    expect(await findRulesetById(id)).toBeNull();
  });

  it.each([
    false,
    true,
  ])("protects a locked ruleset when retired is %s", async (retired) => {
    const { id, version } = await setup();

    await db
      .update(rulesets)
      .set({
        lockedAt: new Date(),
        retiredAt: retired ? new Date() : null,
      })
      .where(eq(rulesets.id, id));

    const before = await findRulesetById(id);

    expect(await deleteRuleset({ id, version })).toEqual({
      status: "locked",
    });

    expect(await findRulesetById(id)).toEqual(before);
  });

  it("rejects deletion after another administrator changes the ruleset", async () => {
    const { id, version } = await setup();

    const updated = await updateRuleset({
      ...regularRuleset,
      id,
      version,
      name: "Revised Rules",
    });

    assert(updated.status === "updated");

    const before = await findRulesetById(id);

    expect(await deleteRuleset({ id, version })).toEqual({
      status: "stale",
    });

    expect(await findRulesetById(id)).toEqual(before);
  });

  it("allows deletion after reviewing the latest configuration", async () => {
    const { id, version } = await setup();

    const updated = await updateRuleset({
      ...regularRuleset,
      id,
      version,
      name: "Revised Rules",
    });

    assert(updated.status === "updated");

    expect(
      await deleteRuleset({
        id,
        version: updated.version,
      }),
    ).toEqual({ status: "deleted" });

    expect(await findRulesetById(id)).toBeNull();
  });

  it("reports a nonexistent ruleset", async () => {
    expect(
      await deleteRuleset({
        id: randomUUID(),
        version: 1,
      }),
    ).toEqual({ status: "not-found" });
  });

  it("leaves unrelated rulesets and their child records untouched", async () => {
    const { id, version } = await setup();

    const other = await createRuleset({
      ...regularRuleset,
      name: "Other Rules",
    });

    assert(other.status === "created");

    const before = rulesetSchema.parse(await findRulesetById(other.id));

    expect(await deleteRuleset({ id, version })).toEqual({
      status: "deleted",
    });

    expect(await findRulesetById(other.id)).toEqual(before);
  });

  it("allows reuse of a deleted ruleset's name", async () => {
    const { id, version } = await setup();

    await deleteRuleset({ id, version });

    const replacement = await createRuleset(regularRuleset);

    assert(replacement.status === "created");

    expect(replacement.id).not.toBe(id);

    expect(await findRulesetById(replacement.id)).toMatchObject({
      name: regularRuleset.name,
      version: 1,
    });
  });

  it("handles concurrent deletion requests safely", async () => {
    const { id, version } = await setup();

    const results = await Promise.all([
      deleteRuleset({ id, version }),
      deleteRuleset({ id, version }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "deleted",
      "not-found",
    ]);

    expect(await findRulesetById(id)).toBeNull();
  });

  it("prevents a concurrent edit and deletion from both succeeding", async () => {
    const { id, version } = await setup();

    const [update, deletion] = await Promise.all([
      updateRuleset({
        ...regularRuleset,
        id,
        version,
        name: "Revised Rules",
      }),
      deleteRuleset({ id, version }),
    ]);

    if (update.status === "updated") {
      expect(deletion.status).toBe("stale");

      expect(await findRulesetById(id)).toMatchObject({
        name: "Revised Rules",
        version: 2,
      });
    } else {
      expect(update.status).toBe("not-found");
      expect(deletion.status).toBe("deleted");
      expect(await findRulesetById(id)).toBeNull();
    }
  });
});

describe("tournament ruleset assignments", () => {
  async function setup(
    status: "draft" | "scheduled" | "postponed" | "cancelled",
  ) {
    const result = await createRuleset(regularRuleset);

    assert(result.status === "created");

    const [tournament] = await db
      .insert(tournaments)
      .values({
        status,
        rulesetId: result.id,
        scheduledAt:
          status === "draft" ? null : new Date("2099-01-17T02:00:00Z"),
      })
      .returning();

    return {
      rulesetId: result.id,
      tournamentId: tournament.id,
    };
  }

  it.each([
    "draft",
    "scheduled",
    "postponed",
  ] as const)("prevents retirement while assigned to a %s tournament", async (status) => {
    const { rulesetId } = await setup(status);

    const result = await setRulesetRetired({
      id: rulesetId,
      retired: true,
    });

    expect(result).toEqual({ status: "assigned" });

    const stored = await findRulesetById(rulesetId);

    expect(stored?.retiredAt).toBeNull();
  });

  it("allows retirement when only cancelled tournaments reference the ruleset", async () => {
    const { rulesetId } = await setup("cancelled");

    const result = await setRulesetRetired({
      id: rulesetId,
      retired: true,
    });

    expect(result).toEqual({ status: "retired" });

    const stored = await findRulesetById(rulesetId);

    expect(stored?.retiredAt).toBeInstanceOf(Date);
  });

  it("prevents retirement when both active and cancelled tournaments reference the ruleset", async () => {
    const { rulesetId } = await setup("cancelled");

    await db.insert(tournaments).values({
      rulesetId,
      status: "scheduled",
      scheduledAt: new Date("2099-02-14T02:00:00Z"),
    });

    const result = await setRulesetRetired({
      id: rulesetId,
      retired: true,
    });

    expect(result).toEqual({ status: "assigned" });
  });

  it("allows retirement after removing the last active assignment", async () => {
    const { rulesetId, tournamentId } = await setup("draft");

    await db
      .update(tournaments)
      .set({ rulesetId: null })
      .where(eq(tournaments.id, tournamentId));

    const result = await setRulesetRetired({
      id: rulesetId,
      retired: true,
    });

    expect(result).toEqual({ status: "retired" });
  });

  it("allows restoration of a retired ruleset referenced by a cancelled tournament", async () => {
    const { rulesetId } = await setup("cancelled");

    await setRulesetRetired({
      id: rulesetId,
      retired: true,
    });

    const result = await setRulesetRetired({
      id: rulesetId,
      retired: false,
    });

    expect(result).toEqual({ status: "restored" });
  });

  it.each([
    "draft",
    "scheduled",
    "postponed",
    "cancelled",
  ] as const)("prevents deletion while referenced by a %s tournament", async (status) => {
    const { rulesetId } = await setup(status);

    const result = await deleteRuleset({
      id: rulesetId,
      version: 1,
    });

    expect(result).toEqual({ status: "assigned" });
    expect(await findRulesetById(rulesetId)).not.toBeNull();
  });

  it("prevents deletion of a retired ruleset referenced by a cancelled tournament", async () => {
    const { rulesetId } = await setup("cancelled");

    await setRulesetRetired({
      id: rulesetId,
      retired: true,
    });

    const result = await deleteRuleset({
      id: rulesetId,
      version: 1,
    });

    expect(result).toEqual({ status: "assigned" });
  });

  it("allows deletion after removing the last tournament reference", async () => {
    const { rulesetId, tournamentId } = await setup("draft");

    await db.delete(tournaments).where(eq(tournaments.id, tournamentId));

    const result = await deleteRuleset({
      id: rulesetId,
      version: 1,
    });

    expect(result).toEqual({ status: "deleted" });
    expect(await findRulesetById(rulesetId)).toBeNull();
  });

  it("allows deletion of an unrelated ruleset", async () => {
    const { rulesetId } = await setup("scheduled");

    const other = await createRuleset({
      ...regularRuleset,
      name: "Unassigned Rules",
    });

    assert(other.status === "created");

    const result = await deleteRuleset({
      id: other.id,
      version: 1,
    });

    expect(result).toEqual({ status: "deleted" });
    expect(await findRulesetById(rulesetId)).not.toBeNull();
  });
});

describe("shared ruleset editing", () => {
  async function setup() {
    await db.insert(user).values({
      id: actorId,
      name: "Test Administrator",
      email: "admin@example.com",
      role: "admin",
    });

    const result = await createRuleset(regularRuleset);

    assert(result.status === "created");

    const input: UpdateRulesetInput = {
      ...regularRuleset,
      id: result.id,
      version: 1,
    };

    return input;
  }

  async function assign(
    rulesetId: string,
    status: "draft" | "scheduled" | "postponed" | "cancelled",
    name = "Winter Tournament",
  ) {
    const [tournament] = await db
      .insert(tournaments)
      .values({
        name,
        status,
        rulesetId,
        scheduledAt:
          status === "draft" ? null : new Date("2099-01-17T02:00:00Z"),
      })
      .returning();

    return tournament;
  }

  function changeBuyIn(input: UpdateRulesetInput) {
    return {
      ...input,
      buyIn: {
        ...input.buyIn,
        amount: 75,
      },
    };
  }

  it("updates a draft privately and requires a fresh preview before publication", async () => {
    const input = await setup();

    const draft = await assign(input.id, "draft");
    await db
      .update(tournaments)
      .set({ scheduledAt: new Date("2099-01-17T02:00:00Z") })
      .where(eq(tournaments.id, draft.id));

    const result = await updateRuleset(changeBuyIn(input));
    expect(result.status).toBe("updated");

    // An open draft still shows the old buy-in until the admin reloads.
    const publish = {
      id: draft.id,
      version: draft.version,
      action: "publish",
      reason: null,
    } as const;

    expect(await transitionTournament(publish, actorId)).toEqual({
      status: "stale",
    });
    expect(await db.select().from(tournamentHistory)).toEqual([]);

    const [updated] = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, draft.id));
    expect(updated.version).toBe(draft.version + 1);

    const refreshed = await transitionTournament(
      { ...publish, version: updated.version },
      actorId,
    );
    expect(refreshed.status).toBe("transitioned");
    expect(await db.select().from(tournamentHistory)).toMatchObject([
      { action: "published", snapshot: { ruleset: { buyIn: { amount: 75 } } } },
    ]);
  });

  it.each([
    "scheduled",
    "postponed",
  ] as const)("requires confirmation for a %s tournament", async (status) => {
    const input = await setup();
    const tournament = await assign(input.id, status);

    const result = await updateRuleset(changeBuyIn(input));

    expect(result).toMatchObject({
      status: "confirmation-required",
      tournaments: [
        {
          id: tournament.id,
          name: tournament.name,
          status,
        },
      ],
    });

    const stored = await findRulesetById(input.id);

    expect(stored?.version).toBe(1);
    expect(stored?.buyIn.amount).toBe(50);
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("lists only affected published tournaments", async () => {
    const input = await setup();

    await assign(input.id, "draft");
    await assign(input.id, "cancelled");

    const scheduled = await assign(input.id, "scheduled", "First");
    const postponed = await assign(input.id, "postponed", "Second");

    const result = await updateRuleset(changeBuyIn(input));

    assert(result.status === "confirmation-required");

    expect(result.tournaments).toHaveLength(2);

    expect(result.tournaments.map((tournament) => tournament.id)).toEqual(
      expect.arrayContaining([scheduled.id, postponed.id]),
    );
  });

  it("requires another confirmation when an additional tournament is affected", async () => {
    const input = await setup();

    const first = await assign(input.id, "scheduled", "First");

    const initial = await updateRuleset(changeBuyIn(input));

    assert(initial.status === "confirmation-required");

    expect(initial.tournaments).toHaveLength(1);

    // Another tournament becomes affected while the dialog is open.
    const second = await assign(input.id, "scheduled", "Second");

    const result = await updateRuleset({
      ...changeBuyIn(input),
      confirmedTournamentIds: initial.tournaments.map(
        (tournament) => tournament.id,
      ),
    });

    assert(result.status === "confirmation-required");

    expect(result.tournaments).toHaveLength(2);

    expect(result.tournaments.map((tournament) => tournament.id)).toEqual(
      expect.arrayContaining([first.id, second.id]),
    );

    const stored = await findRulesetById(input.id);

    expect(stored?.version).toBe(1);
    expect(stored?.buyIn.amount).toBe(50);
    expect(await db.select().from(tournamentHistory)).toEqual([]);

    const confirmed = await updateRuleset({
      ...changeBuyIn(input),
      confirmedTournamentIds: result.tournaments.map(
        (tournament) => tournament.id,
      ),
    });

    expect(confirmed.status).toBe("updated");
    expect(await db.select().from(tournamentHistory)).toHaveLength(2);
  });

  it("allows confirmation when a tournament is no longer affected", async () => {
    const input = await setup();

    const first = await assign(input.id, "scheduled", "First");
    const second = await assign(input.id, "scheduled", "Second");

    const initial = await updateRuleset(changeBuyIn(input));

    assert(initial.status === "confirmation-required");

    await db
      .update(tournaments)
      .set({ status: "cancelled" })
      .where(eq(tournaments.id, second.id));

    const result = await updateRuleset({
      ...changeBuyIn(input),
      confirmedTournamentIds: [first.id, second.id],
    });

    expect(result.status).toBe("updated");

    const history = await db.select().from(tournamentHistory);

    expect(history).toHaveLength(1);
    expect(history[0].tournamentId).toBe(first.id);
  });

  it("rejects confirmation for unrelated tournament IDs", async () => {
    const input = await setup();

    const tournament = await assign(input.id, "scheduled");
    const draft = await assign(input.id, "draft");

    const result = await updateRuleset({
      ...changeBuyIn(input),
      confirmedTournamentIds: [draft.id],
    });

    assert(result.status === "confirmation-required");

    expect(result.tournaments).toHaveLength(1);
    expect(result.tournaments[0].id).toBe(tournament.id);

    const stored = await findRulesetById(input.id);

    expect(stored?.version).toBe(1);
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("records confirmed changes for every affected tournament", async () => {
    const input = await setup();

    const scheduled = await assign(input.id, "scheduled", "First");
    const postponed = await assign(input.id, "postponed", "Second");

    await assign(input.id, "draft");
    await assign(input.id, "cancelled");

    const result = await updateRuleset({
      ...changeBuyIn(input),
      confirmedTournamentIds: [scheduled.id, postponed.id],
      reason: "Updated buy-in amount",
    });

    expect(result).toEqual({
      status: "updated",
      id: input.id,
      version: 2,
    });

    const history = await db.select().from(tournamentHistory);

    expect(history).toHaveLength(2);

    expect(history.map((entry) => entry.tournamentId)).toEqual(
      expect.arrayContaining([scheduled.id, postponed.id]),
    );

    for (const entry of history) {
      expect(entry).toMatchObject({
        actorId,
        action: "rulesetUpdated",
        reason: "Updated buy-in amount",
        snapshot: {
          schemaVersion: 1,
          ruleset: {
            buyIn: {
              amount: 75,
              chips: 10000,
            },
          },
        },
      });
    }

    const stored = await db.select().from(tournaments);

    for (const tournament of stored) {
      expect(tournament.version).toBe(
        tournament.status === "cancelled" ? 1 : 2,
      );
    }
  });

  it("allows confirmed changes without a reason", async () => {
    const input = await setup();

    const tournament = await assign(input.id, "scheduled");

    const result = await updateRuleset({
      ...changeBuyIn(input),
      confirmedTournamentIds: [tournament.id],
    });

    expect(result.status).toBe("updated");

    const [entry] = await db.select().from(tournamentHistory);

    expect(entry.reason).toBeNull();
  });

  it("ignores cancelled tournaments when editing a ruleset", async () => {
    const input = await setup();
    const cancelled = await assign(input.id, "cancelled");

    const result = await updateRuleset(changeBuyIn(input));

    expect(result.status).toBe("updated");
    expect(await db.select().from(tournamentHistory)).toEqual([]);

    const [stored] = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, cancelled.id));

    expect(stored.version).toBe(1);
  });

  it("allows VIP-only changes without confirmation or history", async () => {
    const input = await setup();

    await assign(input.id, "scheduled");

    const result = await updateRuleset({
      ...input,
      buyIn: {
        ...input.buyIn,
        vipContribution: 15,
      },
    });

    expect(result.status).toBe("updated");

    const stored = await findRulesetById(input.id);

    expect(stored?.buyIn.vipContribution).toBe(15);
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("ignores changes to season rebuy limits", async () => {
    const input = await setup();

    await assign(input.id, "scheduled");

    const result = await updateRuleset({
      ...input,
      rebuys: {
        ...input.rebuys,
        options: input.rebuys.options.map((option) => ({
          ...option,
          countsToward: {
            ...option.countsToward,
            season: !option.countsToward.season,
          },
        })),
      },
    });

    expect(result.status).toBe("updated");
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("does not treat reordered options as player-visible changes", async () => {
    const input = await setup();

    await assign(input.id, "scheduled");

    const result = await updateRuleset({
      ...input,
      buyIn: {
        ...input.buyIn,
        vipContribution: 15,
      },
      addOns: [...input.addOns].reverse(),
      bonuses: [...input.bonuses].reverse(),
      rebuys: {
        ...input.rebuys,
        options: [...input.rebuys.options].reverse(),
      },
      payoutTiers: [...input.payoutTiers].reverse(),
    });

    expect(result.status).toBe("updated");
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("recognizes changes to payout finishing order", async () => {
    const input = await setup();

    await assign(input.id, "scheduled");

    const result = await updateRuleset({
      ...input,
      payoutTiers: input.payoutTiers.map((tier) => ({
        ...tier,
        basisPoints: [...tier.basisPoints].reverse(),
      })),
    });

    expect(result.status).toBe("confirmation-required");
  });

  it.each([
    "draft",
    "scheduled",
    "postponed",
  ] as const)("rejects incompatible ruleset changes for a %s tournament", async (status) => {
    const input = await setup();

    const tournament = await assign(input.id, status);

    // This is a valid satellite configuration, but a standalone
    // tournament would have purchase revenue without payout tiers.
    const result = await updateRuleset({
      ...input,
      buyIn: {
        ...input.buyIn,
        vipContribution: input.buyIn.amount,
      },
      rebuys: { limit: 0, options: [] },
      addOns: [],
      payoutTiers: [],
      confirmedTournamentIds: [tournament.id],
    });

    expect(result).toEqual({ status: "tournament-ineligible" });

    const stored = await findRulesetById(input.id);

    expect(stored?.version).toBe(1);
    expect(stored?.payoutTiers).toHaveLength(2);
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });

  it("leaves unrelated tournaments unchanged", async () => {
    const input = await setup();

    const tournament = await assign(input.id, "scheduled");

    const other = await createRuleset({
      ...regularRuleset,
      name: "Other Rules",
    });

    assert(other.status === "created");

    const unrelated = await assign(other.id, "scheduled");

    await updateRuleset({
      ...changeBuyIn(input),
      confirmedTournamentIds: [tournament.id],
    });

    const [stored] = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, unrelated.id));

    expect(stored.version).toBe(1);

    const history = await db
      .select()
      .from(tournamentHistory)
      .where(eq(tournamentHistory.tournamentId, unrelated.id));

    expect(history).toEqual([]);
  });

  it("rolls back ruleset changes when history recording fails", async () => {
    const input = await setup();
    const tournament = await assign(input.id, "scheduled");

    const original = await findRulesetById(input.id);

    // The nonexistent actor violates the history foreign key after
    // the ruleset and tournament updates have already been attempted.
    await expect(
      saveRuleset(
        {
          ...changeBuyIn(input),
          bonuses: [],
          confirmedTournamentIds: [tournament.id],
        },
        "nonexistent-user",
      ),
    ).rejects.toThrow();

    expect(await findRulesetById(input.id)).toEqual(original);

    const [stored] = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, tournament.id));

    expect(stored.version).toBe(1);
    expect(await db.select().from(tournamentHistory)).toEqual([]);
  });
});
