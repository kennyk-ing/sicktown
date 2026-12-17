import { eq } from "drizzle-orm";
import { auth } from "#/auth/auth.server";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import type { SetPlayerAccountSuspendedInput } from "./schemas";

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
