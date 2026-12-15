import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { findPlayerAccount, provisionPlayerAccount } from "./account.server";
import { createPlayer } from "./service.server";

describe("player account service", () => {
  it("creates and associates a user account", async () => {
    const playerResult = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(playerResult.status === "created");

    const { player } = playerResult;

    const result = await provisionPlayerAccount({
      playerId: player.id,
      email: "john@example.test",
    });

    expect(result.status).toBe("created");

    expect(await findPlayerAccount(player.id)).toMatchObject({
      email: "john@example.test",
      role: "user",
      banned: false,
    });
  });

  it("rejects provisioning for a nonexistent player", async () => {
    const result = await provisionPlayerAccount({
      playerId: randomUUID(),
      email: "john@example.test",
    });

    expect(result.status).toBe("player-not-found");
    expect(await db.select().from(user)).toHaveLength(0);
  });

  it("returns null for a player without an account", async () => {
    const playerResult = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(playerResult.status === "created");

    const { player } = playerResult;

    expect(await findPlayerAccount(player.id)).toBeNull();
  });

  it("rejects provisioning a second account for a player", async () => {
    const playerResult = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(playerResult.status === "created");

    const { player } = playerResult;

    await provisionPlayerAccount({
      playerId: player.id,
      email: "john@example.test",
    });

    const result = await provisionPlayerAccount({
      playerId: player.id,
      email: "other@example.test",
    });

    expect(result.status).toBe("already-linked");
    expect(await db.select().from(user)).toHaveLength(1);

    expect(await findPlayerAccount(player.id)).toMatchObject({
      email: "john@example.test",
    });
  });

  it("rejects an email belonging to an existing account", async () => {
    const firstResult = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(firstResult.status === "created");

    const first = firstResult.player;

    const secondResult = await createPlayer({
      firstName: "Jane",
      lastName: "Smith",
    });

    assert(secondResult.status === "created");

    const second = secondResult.player;

    await provisionPlayerAccount({
      playerId: first.id,
      email: "john@example.test",
    });

    const result = await provisionPlayerAccount({
      playerId: second.id,
      email: "john@example.test",
    });

    expect(result.status).toBe("email-in-use");
    expect(await findPlayerAccount(second.id)).toBeNull();
    expect(await db.select().from(user)).toHaveLength(1);
  });

  it("prevents concurrent provisioning of multiple accounts", async () => {
    const playerResult = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(playerResult.status === "created");

    const { player } = playerResult;

    const results = await Promise.all([
      provisionPlayerAccount({
        playerId: player.id,
        email: "first@example.test",
      }),
      provisionPlayerAccount({
        playerId: player.id,
        email: "second@example.test",
      }),
    ]);

    expect(
      results.filter((result) => result.status === "created"),
    ).toHaveLength(1);

    expect(await db.select().from(user)).toHaveLength(1);
    expect(await findPlayerAccount(player.id)).not.toBeNull();
  });
});
