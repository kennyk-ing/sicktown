import { DrizzleQueryError, eq } from "drizzle-orm";
import { DatabaseError } from "pg";
import { auth } from "#/auth/auth.server";
import {
  type Account,
  canRevokeSessions,
  canSuspendAccount,
} from "#/auth/policies";
import { roleSchema } from "#/auth/roles";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { tryRecordAuditLog } from "#/features/audit/service.server";
import type {
  ChangePlayerAccountRoleInput,
  SetPlayerAccountSuspendedInput,
} from "./schemas";

function isLastActiveAdminError(error: unknown): boolean {
  // Drizzle wraps PostgreSQL errors. Inspect the original error
  // to identify which database safeguard rejected the operation.
  const cause = error instanceof DrizzleQueryError ? error.cause : error;

  return (
    cause instanceof DatabaseError &&
    cause.code === "23001" &&
    cause.constraint === "last_active_admin"
  );
}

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

  if (!account) {
    return null;
  }

  return {
    ...account,
    role: roleSchema.parse(account.role),
  };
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

  // Another administrator may have already completed this action.
  // Preserve the existing suspension reason and avoid duplicate audit entries.
  if (Boolean(account.banned) === input.suspended) {
    return { status: "status-changed" } as const;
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
      if (isLastActiveAdminError(error)) {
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

export async function changePlayerAccountRole(
  input: ChangePlayerAccountRoleInput,
  actor: Account,
  headers: Headers,
) {
  const account = await findPlayerAccount(input.playerId);

  if (!account) {
    return { status: "account-not-found" } as const;
  }

  // Another administrator may have changed the role since
  // the player detail page was loaded.
  if (account.role !== input.expectedRole) {
    return { status: "role-changed" } as const;
  }

  try {
    await auth.api.setRole({
      body: {
        userId: account.id,
        role: input.newRole,
      },
      headers,
    });
  } catch (error) {
    if (isLastActiveAdminError(error)) {
      return { status: "last-active-admin" } as const;
    }

    throw error;
  }

  await tryRecordAuditLog({
    actorId: actor.id,
    targetId: account.id,
    action: "roleChanged",
    previousValue: { role: input.expectedRole },
    newValue: { role: input.newRole },
  });

  return { status: "updated" } as const;
}
