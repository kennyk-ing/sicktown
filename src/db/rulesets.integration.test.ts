import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "#/db/index.server";
import { bonusOptions, rulesets } from "#/db/schema";

async function createRuleset(name = "Test Rules") {
  const [ruleset] = await db
    .insert(rulesets)
    .values({
      name,
      minimumPlayers: 8,
      playerCapacity: 20,
      waitlistCapacity: 0,
      buyInAmount: 50,
      buyInVipContribution: 5,
      buyInChips: 10000,
      rebuyLimit: 1,
    })
    .returning({ id: rulesets.id });

  return ruleset;
}

async function lockRuleset(id: string) {
  const lockedAt = new Date();

  const [locked] = await db
    .update(rulesets)
    .set({ lockedAt })
    .where(eq(rulesets.id, id))
    .returning();

  expect(locked.lockedAt).toEqual(lockedAt);

  return locked;
}

async function createLockedRuleset() {
  const { id } = await createRuleset();
  return lockRuleset(id);
}

async function insertTier(shares: number[]) {
  const ruleset = await createRuleset();

  return db.$client.query(
    `INSERT INTO payout_tiers
       (ruleset_id, minimum_players, payout_basis_points)
     VALUES ($1, 8, $2)
     RETURNING payout_basis_points`,
    [ruleset.id, shares],
  );
}

describe("payout tier constraints", () => {
  it.each([
    { shares: [10000, 0], constraint: "payout_tiers_shares" },
    { shares: [10000, null], constraint: "payout_tiers_shares" },
    {
      shares: [2000, ...Array<number>(8).fill(1000)],
      constraint: "payout_tiers_places",
    },
    { shares: [[6000, 4000]], constraint: "payout_tiers_dimensions" },
  ])("rejects malformed payout arrays via $constraint ($shares)", async ({
    shares,
    constraint,
  }) => {
    const { id } = await createRuleset();
    await expect(
      db.$client.query(
        "INSERT INTO payout_tiers (ruleset_id, minimum_players, payout_basis_points) VALUES ($1, 8, $2)",
        [id, shares],
      ),
    ).rejects.toMatchObject({ code: "23514", constraint });
  });

  it("rejects duplicate attendance thresholds within a ruleset", async () => {
    const { id } = await createRuleset();
    const query =
      "INSERT INTO payout_tiers (ruleset_id, minimum_players, payout_basis_points) VALUES ($1, 8, $2)";
    await db.$client.query(query, [id, [10000]]);
    await expect(
      db.$client.query(query, [id, [6000, 4000]]),
    ).rejects.toMatchObject({
      code: "23505",
    });
  });

  it("preserves finishing order for a valid 100% payout", async () => {
    const shares = [5000, 3250, 1750];
    const result = await insertTier(shares);

    expect(result.rows[0].payout_basis_points).toEqual(shares);
  });

  it.each([
    { total: 9999, shares: [6000, 3999] },
    { total: 10001, shares: [6000, 4001] },
  ])("rejects a total of $total basis points", async ({ shares }) => {
    await expect(insertTier(shares)).rejects.toMatchObject({
      code: "23514", // PostgreSQL's error code for a check constraint violation.
      constraint: "payout_tiers_total",
    });
  });
});

describe("ruleset name uniqueness", () => {
  it.each([
    "active",
    "retired",
  ])("rejects case-insensitive duplicates of %s rulesets", async (state) => {
    const original = await createRuleset("Standard");
    const other = await createRuleset("Other Rules");

    if (state === "retired") {
      await db
        .update(rulesets)
        .set({ retiredAt: new Date() })
        .where(eq(rulesets.id, original.id));
    }

    await expect(
      db.$client.query("UPDATE rulesets SET name = $1 WHERE id = $2", [
        "STANDARD",
        other.id,
      ]),
    ).rejects.toMatchObject({
      code: "23505", // PostgreSQL unique_violation
      constraint: "rulesets_name_lower_unique",
    });
  });
});

describe("ruleset immutability", () => {
  it("allows edits and deletion before locking", async () => {
    const { id } = await createRuleset();
    const byId = eq(rulesets.id, id);

    const [edited] = await db
      .update(rulesets)
      .set({ playerCapacity: 24 })
      .where(byId)
      .returning();

    expect(edited.playerCapacity).toBe(24);

    const deleted = await db.delete(rulesets).where(byId).returning();
    expect(deleted).toHaveLength(1);
  });

  it("allows retirement and restoration without changing the lock", async () => {
    const { id, lockedAt } = await createLockedRuleset();

    for (const retiredAt of [new Date(), null]) {
      const [row] = await db
        .update(rulesets)
        .set({ retiredAt })
        .where(eq(rulesets.id, id))
        .returning();

      expect(row).toMatchObject({ retiredAt, lockedAt });
    }
  });

  it.each([
    {
      action: "renaming the ruleset",
      query: "UPDATE rulesets SET name = 'Renamed' WHERE id = $1",
    },
    {
      action: "editing the description",
      query: "UPDATE rulesets SET description = 'Changed' WHERE id = $1",
    },
    {
      action: "editing the buy-in",
      query: "UPDATE rulesets SET buy_in_amount = 60 WHERE id = $1",
    },
    {
      action: "clearing the lock",
      query: "UPDATE rulesets SET locked_at = NULL WHERE id = $1",
    },
    {
      action: "changing the lock timestamp",
      query: `UPDATE rulesets
              SET locked_at = locked_at + interval '1 day' WHERE id = $1`,
    },
    {
      action: "changing rules during retirement",
      query: `UPDATE rulesets
              SET retired_at = now(), player_capacity = 24 WHERE id = $1`,
    },
    {
      action: "deleting the ruleset",
      query: "DELETE FROM rulesets WHERE id = $1",
    },
    {
      action: "incrementing the configuration version",
      query: "UPDATE rulesets SET version = version + 1 WHERE id = $1",
    },
  ])("rejects $action after locking", async ({ query }) => {
    const { id } = await createLockedRuleset();

    await expect(db.$client.query(query, [id])).rejects.toMatchObject({
      code: "23001", // PostgreSQL restrict_violation
    });
  });
});

const childTables = [
  {
    table: "rebuy_options",
    insert: `INSERT INTO rebuy_options
      (ruleset_id, name, amount, vip_contribution, chips,
       counts_toward_tournament_limit, counts_toward_season_limit)
      VALUES ($1, 'Standard', 20, 5, 5000, true, true)`,
    change: "amount = 25",
  },
  {
    table: "add_on_options",
    insert: `INSERT INTO add_on_options
      (ruleset_id, name, amount, vip_contribution, chips)
      VALUES ($1, 'Add-on', 10, 2, 3000)`,
    change: "amount = 15",
  },
  {
    table: "bonus_options",
    insert: `INSERT INTO bonus_options (ruleset_id, name, chips)
      VALUES ($1, 'High Hand', 500)`,
    change: "chips = 750",
  },
  {
    table: "payout_tiers",
    insert: `INSERT INTO payout_tiers
      (ruleset_id, minimum_players, payout_basis_points)
      VALUES ($1, 8, ARRAY[6000, 4000])`,
    change: "minimum_players = 10",
  },
];

const namedChildTables = childTables.filter(
  ({ table }) => table !== "payout_tiers",
);

describe.each(namedChildTables)("$table name uniqueness", ({
  table,
  insert,
}) => {
  it("allows identical names in different rulesets", async () => {
    const first = await createRuleset();
    const second = await createRuleset("Other Rules");

    await db.$client.query(insert, [first.id]);
    const result = await db.$client.query(insert, [second.id]);

    expect(result.rowCount).toBe(1);
  });

  it("rejects case-insensitive duplicates within a ruleset", async () => {
    const { id } = await createRuleset();

    await db.$client.query(insert, [id]);

    // Change the capitalization before inserting the original name again.
    const changed = await db.$client.query(
      `UPDATE ${table} SET name = upper(name)
       WHERE ruleset_id = $1 AND name <> upper(name)`,
      [id],
    );

    expect(changed.rowCount).toBe(1);

    await expect(db.$client.query(insert, [id])).rejects.toMatchObject({
      code: "23505",
      constraint: `${table}_ruleset_id_name_lower_unique`,
    });
  });
});

describe.each(childTables)("$table", ({ table, insert, change }) => {
  // Only fixed test fixtures supply SQL fragments. IDs stay parameterized.
  const update = `UPDATE ${table} SET ${change} WHERE ruleset_id = $1`;
  const remove = `DELETE FROM ${table} WHERE ruleset_id = $1`;

  it("allows edits and cascades deletion of an unlocked ruleset", async () => {
    const { id } = await createRuleset();
    await db.$client.query(insert, [id]);

    const edited = await db.$client.query(update, [id]);
    expect(edited.rowCount).toBe(1);

    await db.delete(rulesets).where(eq(rulesets.id, id));

    const remaining = await db.$client.query(
      `SELECT 1 FROM ${table} WHERE ruleset_id = $1`,
      [id],
    );
    expect(remaining.rows).toHaveLength(0);
  });

  it("rejects inserts after locking", async () => {
    const { id } = await createLockedRuleset();

    await expect(db.$client.query(insert, [id])).rejects.toMatchObject({
      code: "23001",
    });
  });

  it.each([
    { action: "updates", query: update },
    { action: "deletes", query: remove },
  ])("rejects $action after locking", async ({ query }) => {
    const { id } = await createRuleset();
    await db.$client.query(insert, [id]);
    await lockRuleset(id);

    await expect(db.$client.query(query, [id])).rejects.toMatchObject({
      code: "23001",
    });
  });

  it.each([
    "into",
    "out of",
  ])("rejects moving a row %s a locked ruleset", async (direction) => {
    const source = await createRuleset();
    const target = await createRuleset("Other Rules");

    await db.$client.query(insert, [source.id]);
    await lockRuleset(direction === "into" ? target.id : source.id);

    await expect(
      db.$client.query(
        `UPDATE ${table} SET ruleset_id = $2 WHERE ruleset_id = $1`,
        [source.id, target.id],
      ),
    ).rejects.toMatchObject({ code: "23001" });
  });
});

describe("ruleset concurrency", () => {
  it("blocks locking a ruleset while a child write is pending", async () => {
    const { id } = await createRuleset();

    await db.transaction(async (tx) => {
      await tx.insert(bonusOptions).values({
        rulesetId: id,
        name: "High Hand",
        chips: 500,
      });

      // Use a second connection to request the lock needed to set locked_at.
      await expect(
        db.$client.query(
          `SELECT id FROM rulesets
           WHERE id = $1 FOR NO KEY UPDATE NOWAIT`,
          [id],
        ),
      ).rejects.toMatchObject({ code: "55P03" });
    });

    // Once the child write commits, locking the ruleset must succeed.
    await lockRuleset(id);
  });
});
