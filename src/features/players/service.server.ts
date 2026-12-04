import { asc } from "drizzle-orm";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";

export const listPlayers = async () => {
  return db
    .select()
    .from(players)
    .orderBy(asc(players.lastName), asc(players.firstName));
};
