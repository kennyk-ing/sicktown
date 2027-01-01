import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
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
import { type TestDatabaseTarget, verifyTestDatabase } from "./verify-database";

export async function resetTestDatabase(
  database: typeof db,
  target: TestDatabaseTarget,
) {
  // Keep the same PostgreSQL connection for verification and cleanup.
  const client = await database.$client.connect();

  try {
    await verifyTestDatabase(client, target);

    const connection = drizzle({ client });

    // Clear test data without firing row-level DELETE triggers.
    // List every related table so new dependencies require an explicit update.
    await connection.execute(sql`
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
  } finally {
    client.release();
  }
}
