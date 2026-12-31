import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { account, session, user, verification } from "#/db/auth-schema";
import type { db } from "#/db/index.server";
import {
  addOnOptions,
  auditLogs,
  bonusOptions,
  payoutTiers,
  players,
  rebuyOptions,
  rulesets,
  tournamentHistory,
  tournaments,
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

  // Clear test data without firing row-level DELETE triggers.
  // List every related table so new dependencies require an explicit update.
  await database.execute(sql`
  TRUNCATE TABLE
    ${auditLogs},
    ${tournamentHistory},
    ${tournaments},
    ${rulesets},
    ${rebuyOptions},
    ${addOnOptions},
    ${bonusOptions},
    ${payoutTiers},
    ${players},
    ${account},
    ${session},
    ${verification},
    ${user}
  RESTRICT
`);
}
