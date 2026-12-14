import type { Pool } from "pg";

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
