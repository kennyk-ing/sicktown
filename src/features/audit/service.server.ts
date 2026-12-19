import type { db } from "#/db/index.server";
import { auditLogs } from "#/db/schema";
import { type AuditEntry, auditEntrySchema } from "./schemas";

// In db.transaction(async (tx) => { ... }), extract the type of
// the callback first, then extract the type of its tx parameter.
type TransactionCallback = Parameters<typeof db.transaction>[0];
type Transaction = Parameters<TransactionCallback>[0];

// Accept the existing transaction so a failed audit entry also
// undoes the administrative change that triggered it.
export async function recordAuditLog(
  tx: Transaction,
  entry: AuditEntry,
): Promise<void> {
  const validated = auditEntrySchema.parse(entry);

  await tx.insert(auditLogs).values(validated);
}
