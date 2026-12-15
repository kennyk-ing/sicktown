import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { auth } from "#/auth/auth.server";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import * as accountService from "./account.server";
import {
  createPlayer,
  findPlayerById,
  listPlayers,
  updatePlayer,
} from "./service.server";

describe("player service", () => {
  it("returns an empty roster when no players exist", async () => {
    expect(await listPlayers()).toEqual([]);
  });

  it("creates a player with database defaults", async () => {
    const result = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(result.status === "created");

    const { player } = result;

    expect(player).toMatchObject({
      firstName: "John",
      lastName: "Smith",
      isActive: true,
      id: expect.any(String),
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
  });

  it("retrieves a previously created player", async () => {
    const result = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(result.status === "created");

    const { player } = result;

    expect(await findPlayerById(player.id)).toEqual(player);
  });

  it("returns null for a nonexistent player", async () => {
    expect(await findPlayerById(randomUUID())).toBeNull();
  });

  it("sorts players by last name and then first name", async () => {
    await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    await createPlayer({
      firstName: "Zach",
      lastName: "Adams",
    });

    await createPlayer({
      firstName: "Alice",
      lastName: "Smith",
    });

    const players = await listPlayers();

    expect(
      players.map((player) => `${player.firstName} ${player.lastName}`),
    ).toEqual(["Zach Adams", "Alice Smith", "John Smith"]);
  });

  it("updates player information", async () => {
    const result = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(result.status === "created");

    const { player } = result;

    const updated = await updatePlayer({
      id: player.id,
      firstName: "Jonathan",
      lastName: "Smith",
      isActive: true,
    });

    expect(updated?.firstName).toBe("Jonathan");

    expect(await findPlayerById(player.id)).toEqual(updated);
  });

  it("deactivates a player without deleting the record", async () => {
    const result = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    assert(result.status === "created");

    const { player } = result;

    await updatePlayer({
      id: player.id,
      firstName: player.firstName,
      lastName: player.lastName,
      isActive: false,
    });

    const updated = await findPlayerById(player.id);

    expect(updated?.isActive).toBe(false);
    expect(await listPlayers()).toHaveLength(1);
  });

  it("returns null when updating a nonexistent player", async () => {
    const result = await updatePlayer({
      id: randomUUID(),
      firstName: "John",
      lastName: "Smith",
      isActive: true,
    });

    expect(result).toBeNull();
  });
});

describe("player creation with optional account provisioning", () => {
  it("creates a player without requesting an account", async () => {
    const result = await createPlayer({
      firstName: "John",
      lastName: "Smith",
      email: "",
    });

    assert(result.status === "created");

    expect(result.accountStatus).toBe("not-requested");
    expect(await accountService.findPlayerAccount(result.player.id)).toBeNull();
    expect(await db.select().from(players)).toHaveLength(1);
    expect(await db.select().from(user)).toHaveLength(0);
  });

  it("creates a player with an associated account", async () => {
    const result = await createPlayer({
      firstName: "John",
      lastName: "Smith",
      email: "john@example.test",
    });

    assert(result.status === "created");

    expect(result.accountStatus).toBe("created");

    expect(
      await accountService.findPlayerAccount(result.player.id),
    ).toMatchObject({
      email: "john@example.test",
      role: "user",
    });

    expect(await db.select().from(players)).toHaveLength(1);
    expect(await db.select().from(user)).toHaveLength(1);
  });

  it("rejects an email associated with another player", async () => {
    const existing = await createPlayer({
      firstName: "John",
      lastName: "Smith",
      email: "john@example.test",
    });

    assert(existing.status === "created");
    expect(existing.accountStatus).toBe("created");

    const result = await createPlayer({
      firstName: "Jane",
      lastName: "Smith",
      email: "john@example.test",
    });

    expect(result).toEqual({
      status: "email-in-use",
      existingPlayer: {
        id: existing.player.id,
        firstName: "John",
        lastName: "Smith",
        isActive: true,
      },
    });

    expect(await db.select().from(players)).toHaveLength(1);
    expect(await db.select().from(user)).toHaveLength(1);
  });

  it("rejects an email belonging to an unlinked account", async () => {
    await auth.api.createUser({
      body: {
        name: "Existing User",
        email: "john@example.test",
        password: "Sicktown-test-password-123!",
        role: "user",
      },
    });

    const result = await createPlayer({
      firstName: "John",
      lastName: "Smith",
      email: "john@example.test",
    });

    expect(result).toEqual({
      status: "email-in-use",
      existingPlayer: null,
    });

    expect(await db.select().from(players)).toHaveLength(0);
    expect(await db.select().from(user)).toHaveLength(1);
  });

  it("preserves the player when account provisioning fails", async () => {
    const provisioning = vi
      .spyOn(accountService, "provisionPlayerAccount")
      .mockRejectedValueOnce(new Error("Simulated provisioning failure"));

    try {
      const result = await createPlayer({
        firstName: "John",
        lastName: "Smith",
        email: "john@example.test",
      });

      assert(result.status === "created");

      expect(result.accountStatus).toBe("failed");

      expect(provisioning).toHaveBeenCalledWith({
        playerId: result.player.id,
        email: "john@example.test",
      });

      expect(await findPlayerById(result.player.id)).toEqual(result.player);

      expect(
        await accountService.findPlayerAccount(result.player.id),
      ).toBeNull();

      expect(await db.select().from(players)).toHaveLength(1);
      expect(await db.select().from(user)).toHaveLength(0);
    } finally {
      provisioning.mockRestore();
    }
  });
});
