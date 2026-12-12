import { boolean, snakeCase, text } from "drizzle-orm/pg-core";
import { primaryKey, timestamps } from "./columns";

export const players = snakeCase.table("players", {
  id: primaryKey(),
  firstName: text().notNull(),
  lastName: text().notNull(),
  isActive: boolean().default(true).notNull(),
  ...timestamps,
});

export type Player = typeof players.$inferSelect;
