import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";

export function isLastActiveAdminError(error: unknown): boolean {
  // Drizzle wraps PostgreSQL errors. Inspect the original error
  // to identify which database safeguard rejected the operation.
  const cause = error instanceof DrizzleQueryError ? error.cause : error;

  return (
    cause instanceof DatabaseError &&
    cause.code === "23001" &&
    cause.constraint === "last_active_admin"
  );
}
