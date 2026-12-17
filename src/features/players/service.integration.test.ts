import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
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
    const player = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    expect(player).toMatchObject({
      firstName: "John",
      lastName: "Smith",
      isActive: true,
      id: expect.any(String),
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
  });

  it("creates a player without creating a user account", async () => {
    await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

    expect(await db.select().from(user)).toHaveLength(0);
  });

  it("retrieves a previously created player", async () => {
    const player = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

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
    const player = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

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
    const player = await createPlayer({
      firstName: "John",
      lastName: "Smith",
    });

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
