import { describe, expect, it } from "vitest";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { resetTestDatabase } from "../../tests/db";

describe("test database safeguards", () => {
  it("preserves existing records when asked to reset the wrong database", async () => {
    const [player] = await db
      .insert(players)
      .values({
        firstName: "Test",
        lastName: "Player",
      })
      .returning();

    // This connection belongs to the integration database, not worker 0.
    await expect(resetTestDatabase(db, 0)).rejects.toThrow(
      "Refusing to modify a database",
    );

    expect(await db.select().from(players)).toEqual([player]);
  });
});
