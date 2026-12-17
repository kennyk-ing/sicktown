import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { findPlayerAccount } from "./account.server";
import { createPlayer } from "./service.server";

describe("player account service", () => {
  it("retrieves a player's associated account", async () => {
    const userId = randomUUID();

    await db.insert(user).values({
      id: userId,
      name: "John Smith",
      email: "john@example.test",
      role: "user",
    });

    const [player] = await db
      .insert(players)
      .values({
        firstName: "John",
        lastName: "Smith",
        userId,
      })
      .returning();

    expect(await findPlayerAccount(player.id)).toEqual({
      id: userId,
      email: "john@example.test",
      role: "user",
      banned: false,
    });
  });

  it("returns null for a player without an account", async () => {
    const player = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    expect(await findPlayerAccount(player.id)).toBeNull();
  });

  it("returns null for a nonexistent player", async () => {
    expect(await findPlayerAccount(randomUUID())).toBeNull();
  });
});
