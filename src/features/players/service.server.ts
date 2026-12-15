import { asc, eq } from "drizzle-orm";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { findAccountByEmail, provisionPlayerAccount } from "./account.server";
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

export const findPlayerIdByUserId = async (userId: string) => {
  const [player] = await db
    .select({ id: players.id })
    .from(players)
    .where(eq(players.userId, userId));

  return player?.id ?? null;
};

export const createPlayer = async ({
  firstName,
  lastName,
  email,
}: CreatePlayerInput) => {
  if (email) {
    const existingAccount = await findAccountByEmail(email);

    if (existingAccount) {
      return {
        status: "email-in-use",
        existingPlayer: existingAccount.player,
      } as const;
    }
  }

  const [player] = await db
    .insert(players)
    .values({ firstName, lastName })
    .returning(playerColumns);

  if (!email) {
    return {
      status: "created",
      player,
      accountStatus: "not-requested",
    } as const;
  }

  // Preserve the player if account provisioning subsequently fails.
  try {
    const result = await provisionPlayerAccount({
      playerId: player.id,
      email,
    });

    return {
      status: "created",
      player,
      accountStatus: result.status,
    } as const;
  } catch (error) {
    console.error("Player account provisioning failed", error);

    return {
      status: "created",
      player,
      accountStatus: "failed",
    } as const;
  }
};

export const updatePlayer = async ({ id, ...data }: UpdatePlayerInput) => {
  const [player] = await db
    .update(players)
    .set(data)
    .where(eq(players.id, id))
    .returning(playerColumns);

  return player ?? null;
};
