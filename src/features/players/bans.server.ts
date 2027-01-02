import { and, desc, eq, inArray } from "drizzle-orm";
import { hasPermission } from "#/auth/permissions";
import type { Account } from "#/auth/policies";
import { isLastActiveAdminError } from "#/db/admin-errors.server";
import { session, user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { auditLogs, players } from "#/db/schema";
import { recordAuditLog } from "#/features/audit/service.server";
import type { SetPlayerBannedInput } from "./schemas";

export async function findPlayerBanDetails(playerId: string) {
  // Include players who have never been banned or have no linked account.
  const rows = await db
    .select({
      bannedAt: players.bannedAt,
      banVersion: players.banVersion,
      entry: {
        id: auditLogs.id,
        action: auditLogs.action,
        createdAt: auditLogs.createdAt,
        reason: auditLogs.reason,
      },
      actorName: user.name,
    })
    .from(players)
    .leftJoin(
      auditLogs,
      and(
        eq(auditLogs.targetPlayerId, players.id),
        inArray(auditLogs.action, ["playerBanned", "playerReinstated"]),
      ),
    )
    .leftJoin(user, eq(user.id, auditLogs.actorId))
    .where(eq(players.id, playerId))
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id));

  if (!rows[0]) return null;

  return {
    bannedAt: rows[0].bannedAt,
    banVersion: rows[0].banVersion,
    history: rows.flatMap(({ entry, actorName }) =>
      entry ? [{ ...entry, actorName }] : [],
    ),
  };
}

export async function setPlayerBanned(
  input: SetPlayerBannedInput,
  actor: Account,
) {
  if (!hasPermission(actor.role, { player: ["ban"] })) {
    return { status: "forbidden" } as const;
  }

  try {
    return await db.transaction(async (tx) => {
      // Another administrator may be changing this player's ban status.
      // Wait for their transaction before deciding whether a change is needed.
      const [player] = await tx
        .select({
          id: players.id,
          userId: players.userId,
          bannedAt: players.bannedAt,
          banVersion: players.banVersion,
        })
        .from(players)
        .where(eq(players.id, input.playerId))
        .for("update");

      if (!player) {
        return { status: "player-not-found" } as const;
      }

      if (player.userId === actor.id) {
        return { status: "protected-player" } as const;
      }

      // A new ban can replace the one the administrator originally reviewed.
      if (
        player.banVersion !== input.expectedBanVersion ||
        (player.bannedAt !== null) === input.banned
      ) {
        return { status: "status-changed" } as const;
      }

      await tx
        .update(players)
        .set({
          bannedAt: input.banned ? new Date() : null,
          banVersion: player.banVersion + 1,
        })
        .where(eq(players.id, player.id));

      // Revoke sessions in this transaction so an audit failure also
      // rolls back the ban and leaves the player's sessions intact.
      if (input.banned && player.userId !== null) {
        await tx.delete(session).where(eq(session.userId, player.userId));
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          targetPlayerId: player.id,
          action: input.banned ? "playerBanned" : "playerReinstated",
          reason: input.reason,
        },
        tx,
      );

      return { status: "updated" } as const;
    });
  } catch (error) {
    if (isLastActiveAdminError(error)) {
      return { status: "last-active-admin" } as const;
    }

    throw error;
  }
}
