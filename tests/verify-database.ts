import type { ClientBase, Pool } from "pg";
import { getE2eWorker } from "../src/e2e-workers.ts";

// Integration tests share one dedicated database.
// Browser tests identify their assigned database by worker index.
export type TestDatabaseTarget = "integration" | number;

export async function verifyTestDatabase(
  client: ClientBase | Pool,
  target: TestDatabaseTarget,
) {
  const expectedDatabase =
    target === "integration"
      ? "sicktown_test"
      : getE2eWorker(target).databaseName;

  // Verify the actual PostgreSQL connection independently of the
  // environment variables used to establish it.
  const result = await client.query(
    "SELECT current_database() AS database, current_user AS username",
  );

  const connection = result.rows[0];

  if (
    connection?.database !== expectedDatabase ||
    connection?.username !== "sicktown_test"
  ) {
    throw new Error(
      `Refusing to modify a database other than ${expectedDatabase} as sicktown_test`,
    );
  }
}
