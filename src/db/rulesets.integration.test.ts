import { describe, expect, it } from "vitest";
import { db } from "#/db/index.server";
import { tournamentRulesets } from "#/db/schema";

async function insertTier(shares: number[]) {
  const [ruleset] = await db
    .insert(tournamentRulesets)
    .values({
      name: "Test Rules",
      version: 1,
      playerCapacity: 20,
      waitlistCapacity: 0,
      buyInAmount: 50,
      buyInVipContribution: 5,
      buyInChips: 10000,
      rebuyLimit: 1,
    })
    .returning({ id: tournamentRulesets.id });

  return db.$client.query(
    `INSERT INTO ruleset_payout_tiers
       (ruleset_id, minimum_players, payout_basis_points)
     VALUES ($1, 8, $2)
     RETURNING payout_basis_points`,
    [ruleset.id, shares],
  );
}

describe("payout tier constraints", () => {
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
      constraint: "payout_tier_total",
    });
  });
});
