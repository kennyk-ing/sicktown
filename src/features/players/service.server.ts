import { asc, eq } from "drizzle-orm";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import type { CreatePlayerInput, UpdatePlayerInput } from "./schemas";

const playerColumns = {
  id: players.id,
  firstName: players.firstName,
  lastName: players.lastName,
  isActive: players.isActive,
  createdAt: players.createdAt,
  updatedAt: players.updatedAt,
};

export const listPlayers = async () => {
  return db
    .select(playerColumns)
    .from(players)
    .orderBy(asc(players.lastName), asc(players.firstName));
};

export const findPlayerById = async (playerId: string) => {
  const [player] = await db
    .select(playerColumns)
    .from(players)
    .where(eq(players.id, playerId));

  return player ?? null;
};

export const createPlayer = async ({
  firstName,
  lastName,
}: CreatePlayerInput) => {
  const [player] = await db
    .insert(players)
    .values({ firstName, lastName })
    .returning(playerColumns);

  return player;
};

export const updatePlayer = async ({ id, ...data }: UpdatePlayerInput) => {
  const [player] = await db
    .update(players)
    .set(data)
    .where(eq(players.id, id))
    .returning(playerColumns);

  return player ?? null;
};
