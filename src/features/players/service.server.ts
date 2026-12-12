import { asc } from "drizzle-orm";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import type { CreatePlayerInput } from "./schemas";

export const listPlayers = async () => {
  return db
    .select()
    .from(players)
    .orderBy(asc(players.lastName), asc(players.firstName));
};

export const createPlayer = async (data: CreatePlayerInput) => {
  const [player] = await db.insert(players).values(data).returning();

  return player;
};
