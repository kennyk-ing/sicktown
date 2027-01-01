import { afterAll, beforeAll, beforeEach } from "vitest";
import { db } from "#/db/index.server";
import { resetTestDatabase } from "./db";
import { verifyTestDatabase } from "./verify-database";

let databaseVerified = false;

beforeAll(async () => {
  await verifyTestDatabase(db.$client, "integration");
  databaseVerified = true;
});

beforeEach(async () => {
  await resetTestDatabase(db, "integration");
});

afterAll(async () => {
  try {
    if (databaseVerified) {
      await resetTestDatabase(db, "integration");
    }
  } finally {
    await db.$client.end();
  }
});
