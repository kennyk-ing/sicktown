import { afterAll, beforeAll, beforeEach } from "vitest";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { verifyTestDatabase } from "./db";

let databaseVerified = false;

beforeAll(async () => {
  await verifyTestDatabase(db.$client);
  databaseVerified = true;
});

beforeEach(async () => {
  if (!databaseVerified) {
    throw new Error("Test database has not been verified");
  }

  await db.delete(players);
});

afterAll(async () => {
  try {
    if (databaseVerified) {
      await db.delete(players);
    }
  } finally {
    await db.$client.end();
  }
});
