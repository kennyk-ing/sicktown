import { db } from "#/db/index.server";
import { auditLogs } from "#/db/schema";
import { type AuditEntry, auditEntrySchema } from "./schemas";

export async function recordAuditLog(
  entry: AuditEntry,
  database: Pick<typeof db, "insert"> = db,
): Promise<void> {
  const validated = auditEntrySchema.parse(entry);

  await database.insert(auditLogs).values(validated);
}

// Player bans and reinstatements must be recorded in the same transaction
// as the change. Only account actions use this best-effort helper.
export async function tryRecordAuditLog(
  entry: Extract<AuditEntry, { targetId: string }>,
): Promise<void> {
  try {
    await recordAuditLog(entry);
  } catch {
    // The administrative action has already succeeded. Reporting
    // failure to the caller could cause them to repeat the action.
    // Database errors may contain sensitive values from the query.
    console.error("Failed to record administrative audit entry", {
      action: entry.action,
      actorId: entry.actorId,
      targetId: entry.targetId,
    });
  }
}
