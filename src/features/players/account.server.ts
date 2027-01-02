import { eq } from "drizzle-orm";
import { auth } from "#/auth/auth.server";
import { type Account, canRevokeSessions } from "#/auth/policies";
import { roleSchema } from "#/auth/roles";
import { isLastActiveAdminError } from "#/db/admin-errors.server";
import { user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { tryRecordAuditLog } from "#/features/audit/service.server";
import type { ChangePlayerAccountRoleInput } from "./schemas";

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
