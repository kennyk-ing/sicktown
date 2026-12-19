import { and, eq, gt } from "drizzle-orm";
import { session, user } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { recordAuditLog } from "#/features/audit/service.server";
import { hasPermission } from "./permissions";
import { parseRoles } from "./roles";

const elevationDuration = 3 * 60 * 60 * 1000;

type EnableElevationOptions = {
  userId: string;
  sessionId: string;
  reason: string;
};

// Only call this after successful authentication. Both IDs must come
// from the newly created Better Auth session, never from client input.
export async function enableElevation({
  userId,
  sessionId,
  reason,
}: EnableElevationOptions) {
  return db.transaction(async (tx) => {
    // Lock the account until the transaction completes so its roles
    // or suspension status cannot change while granting elevation.
    const [account] = await tx
      .select({
        role: user.role,
        banned: user.banned,
      })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");

    if (!account || account.banned) {
      return { status: "forbidden" } as const;
    }

    const roles = parseRoles(account.role);

    if (!roles || !hasPermission(roles, { elevation: ["toggle"] })) {
      return { status: "forbidden" } as const;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + elevationDuration);

    // Elevation shortens the authentication session itself.
    // An already elevated session cannot receive another three hours.
    const [updated] = await tx
      .update(session)
      .set({
        leagueAdminElevated: true,
        expiresAt,
      })
      .where(
        and(
          eq(session.id, sessionId),
          eq(session.userId, userId),
          gt(session.expiresAt, now),
          eq(session.leagueAdminElevated, false),
        ),
      )
      .returning({ id: session.id });

    if (!updated) {
      return { status: "invalid-session" } as const;
    }

    await recordAuditLog(tx, {
      actorId: userId,
      targetId: userId,
      action: "elevationEnabled",
      reason,
      elevated: false,
      newValue: { expiresAt: expiresAt.toISOString() },
    });

    return { status: "enabled", expiresAt } as const;
  });
}
