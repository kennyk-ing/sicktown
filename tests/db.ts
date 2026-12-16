import type { Pool } from "pg";
import { user, verification } from "#/db/auth-schema";
import type { db } from "#/db/index.server";
import { players, tournamentRulesets } from "#/db/schema";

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

  // Deleting rulesets cascades to all associated configuration.
  await database.delete(tournamentRulesets);

  // Remove player associations before deleting users.
  await database.delete(players);

  // Deleting users cascades to their accounts and sessions.
  await database.delete(user);

  await database.delete(verification);
}
