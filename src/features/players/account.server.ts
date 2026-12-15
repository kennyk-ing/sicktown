import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { auth } from "#/auth/auth.server";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import type {
  ProvisionPlayerAccountInput,
  SetPlayerAccountSuspendedInput,
} from "./schemas";

export async function findPlayerAccount(playerId: string) {
  const [account] = await db
    .select({
      id: user.id,
      email: user.email,
      role: user.role,
      banned: user.banned,
    })
    .from(players)
    .innerJoin(user, eq(players.userId, user.id))
    .where(eq(players.id, playerId));

  return account ?? null;
}

export async function findAccountByEmail(email: string) {
  const [account] = await db
    .select({
      id: user.id,
      player: {
        id: players.id,
        firstName: players.firstName,
        lastName: players.lastName,
        isActive: players.isActive,
      },
    })
    .from(user)
    .leftJoin(players, eq(user.id, players.userId))
    .where(eq(user.email, email));

  return account ?? null;
}

export async function provisionPlayerAccount({
  playerId,
  email,
}: ProvisionPlayerAccountInput) {
  const [player] = await db
    .select()
    .from(players)
    .where(eq(players.id, playerId));

  if (!player) {
    return { status: "player-not-found" } as const;
  }

  if (player.userId) {
    return { status: "already-linked" } as const;
  }

  if (await findAccountByEmail(email)) {
    return { status: "email-in-use" } as const;
  }

  // Generate an undisclosed password until email-based setup is available.
  const password = randomBytes(32).toString("base64url");

  const { user: createdUser } = await auth.api.createUser({
    body: {
      name: `${player.firstName} ${player.lastName}`,
      email,
      password,
      role: "user",
    },
  });

  let linked = false;

  try {
    // Never overwrite an association created by a concurrent request.
    const [updatedPlayer] = await db
      .update(players)
      .set({ userId: createdUser.id })
      .where(and(eq(players.id, playerId), isNull(players.userId)))
      .returning({ id: players.id });

    linked = Boolean(updatedPlayer);

    if (!linked) {
      return { status: "link-failed" } as const;
    }

    return { status: "created" } as const;
  } finally {
    // Remove the newly created account if its association failed.
    if (!linked) {
      await db.delete(user).where(eq(user.id, createdUser.id));
    }
  }
}

export async function setPlayerAccountSuspended(
  { playerId, suspended }: SetPlayerAccountSuspendedInput,
  headers: Headers,
) {
  const account = await findPlayerAccount(playerId);

  if (!account) {
    return { status: "account-not-found" } as const;
  }

  if (account.role !== "user") {
    return { status: "protected-account" } as const;
  }

  if (suspended) {
    await auth.api.banUser({
      body: {
        userId: account.id,
      },
      headers,
    });
  } else {
    await auth.api.unbanUser({
      body: {
        userId: account.id,
      },
      headers,
    });
  }

  return { status: "updated" } as const;
}
