import { drizzle } from "drizzle-orm/node-postgres";
import { env } from "#/env.server";
import { relations } from "./relations";

export const db = drizzle(env.DATABASE_URL, {
  relations,
});

// db.transaction accepts a callback as its first argument.
type TransactionCallback = Parameters<typeof db.transaction>[0];

// The callback receives the transaction client as its first argument.
// Infer its type from our configured database so it stays in sync with Drizzle.
export type Transaction = Parameters<TransactionCallback>[0];
