import { test as base } from "@playwright/test";
import { drizzle } from "drizzle-orm/node-postgres";
import { players } from "#/db/schema";
import { verifyTestDatabase } from "../db";
import { loadTestEnv } from "../load-env";

type PlayerFixture = Pick<
  typeof players.$inferInsert,
  "firstName" | "lastName" | "isActive"
>;

type Fixtures = {
  seedPlayers: (records: PlayerFixture[]) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  seedPlayers: [
    async ({}, use) => {
      const db = drizzle(loadTestEnv().DATABASE_URL);

      try {
        await verifyTestDatabase(db.$client);
        await db.delete(players);

        try {
          await use(async (records) => {
            await db.insert(players).values(records);
          });
        } finally {
          await db.delete(players);
        }
      } finally {
        await db.$client.end();
      }
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
