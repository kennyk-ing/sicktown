import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { user, verification } from "#/db/auth-schema";
import type { db } from "#/db/index.server";
import {
  players,
  rulesetAddOnTypes,
  rulesetChipBonusTypes,
  rulesetPayoutTiers,
  rulesetRebuyTypes,
  tournamentRulesets,
} from "#/db/schema";

export async function verifyTestDatabase(client: Pool) {
  const result = await client.query(
    "SELECT current_database() AS database, current_user AS username",
  );

  const connection = result.rows[0];

  if (
    connection?.database !== "sicktown_test" ||
    connection?.username !== "sicktown_test"
  ) {
    throw new Error("Refusing to modify a non-test database");
  }
}

export async function resetTestDatabase(database: typeof db) {
  await verifyTestDatabase(database.$client);

  // Clear locked test rulesets without firing row-level DELETE triggers.
  // List every related table so new dependencies require an explicit update.
  await database.execute(sql`
    TRUNCATE TABLE
      ${tournamentRulesets},
      ${rulesetRebuyTypes},
      ${rulesetAddOnTypes},
      ${rulesetChipBonusTypes},
      ${rulesetPayoutTiers}
    RESTRICT
  `);

  // Remove player associations before deleting users.
  await database.delete(players);

  // Deleting users cascades to their accounts and sessions.
  await database.delete(user);

  await database.delete(verification);
}
