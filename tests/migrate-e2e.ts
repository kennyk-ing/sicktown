import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { getE2eWorker, getE2eWorkerCount } from "../src/e2e-workers.ts";
import { loadE2eEnv } from "./load-env.ts";
import { verifyTestDatabase } from "./verify-database.ts";

async function migrateWorker(index: number) {
  const worker = getE2eWorker(index);
  const env = loadE2eEnv(index);

  const client = new Client({
    connectionString: env.DATABASE_URL,
  });

  try {
    await client.connect();

    // Verify the actual connection before allowing schema changes.
    await verifyTestDatabase(client, index);

    const database = drizzle({ client });

    await migrate(database, {
      migrationsFolder: "./drizzle",
    });

    console.log(`Migrated ${worker.databaseName}`);
  } finally {
    await client.end();
  }
}

const workerCount = getE2eWorkerCount(process.env.SICKTOWN_E2E_WORKERS);

// Each migration operates on a separate database, so workers can
// apply pending migrations concurrently.
await Promise.all(
  Array.from({ length: workerCount }, (_, index) => migrateWorker(index)),
);
