import { afterAll, beforeAll, beforeEach } from "vitest";
import { db } from "#/db/index.server";
import { resetTestDatabase, verifyTestDatabase } from "./db";

let databaseVerified = false;

beforeAll(async () => {
  await verifyTestDatabase(db.$client);
  databaseVerified = true;
});

beforeEach(async () => {
  await resetTestDatabase(db);
});

afterAll(async () => {
  try {
    if (databaseVerified) {
      await resetTestDatabase(db);
    }
  } finally {
    await db.$client.end();
  }
});
