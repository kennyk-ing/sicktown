import { asc, eq } from "drizzle-orm";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import type { CreatePlayerInput, UpdatePlayerInput } from "./schemas";

export const listPlayers = async () => {
  return db
    .select()
    .from(players)
    .orderBy(asc(players.lastName), asc(players.firstName));
};

export const findPlayerById = async (playerId: string) => {
  const [player] = await db
    .select()
    .from(players)
    .where(eq(players.id, playerId));

  return player ?? null;
};

export const createPlayer = async (data: CreatePlayerInput) => {
  const [player] = await db.insert(players).values(data).returning();

  return player;
};

export const updatePlayer = async ({ id, ...data }: UpdatePlayerInput) => {
  const [player] = await db
    .update(players)
    .set(data)
    .where(eq(players.id, id))
    .returning();

  return player ?? null;
};
