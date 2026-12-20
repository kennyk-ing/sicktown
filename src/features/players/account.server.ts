import { DrizzleQueryError, eq } from "drizzle-orm";
import { DatabaseError } from "pg";
import { auth } from "#/auth/auth.server";
import {
  type Account,
  canRevokeSessions,
  canSuspendAccount,
} from "#/auth/policies";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { tryRecordAuditLog } from "#/features/audit/service.server";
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
  input: SetPlayerAccountSuspendedInput,
  actor: Account,
  headers: Headers,
) {
  const account = await findPlayerAccount(input.playerId);

  if (!account) {
    return { status: "account-not-found" } as const;
  }

  if (!canSuspendAccount(actor, account.id)) {
    return { status: "protected-account" } as const;
  }

  if (input.suspended) {
    try {
      await auth.api.banUser({
        body: {
          userId: account.id,
          banReason: input.reason,
        },
        headers,
      });
    } catch (error) {
      const cause = error instanceof DrizzleQueryError ? error.cause : error;

      if (
        cause instanceof DatabaseError &&
        cause.code === "23001" &&
        cause.constraint === "last_active_admin"
      ) {
        return { status: "last-active-admin" } as const;
      }

      throw error;
    }

    await tryRecordAuditLog({
      actorId: actor.id,
      targetId: account.id,
      action: "accountSuspended",
      reason: input.reason,
    });
  } else {
    await auth.api.unbanUser({
      body: {
        userId: account.id,
      },
      headers,
    });

    await tryRecordAuditLog({
      actorId: actor.id,
      targetId: account.id,
      action: "accountRestored",
    });
  }

  return { status: "updated" } as const;
}

export async function revokePlayerSessions(
  playerId: string,
  actor: Account,
  headers: Headers,
) {
  const account = await findPlayerAccount(playerId);

  if (!account) {
    return { status: "account-not-found" } as const;
  }

  if (!canRevokeSessions(actor, account.id)) {
    return { status: "protected-account" } as const;
  }

  await auth.api.revokeUserSessions({
    body: {
      userId: account.id,
    },
    headers,
  });

  return { status: "revoked" } as const;
}
