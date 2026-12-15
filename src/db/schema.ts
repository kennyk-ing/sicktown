import { boolean, snakeCase, text } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import { primaryKey, timestamps } from "./columns";

export const players = snakeCase.table("players", {
  id: primaryKey(),
  firstName: text().notNull(),
  lastName: text().notNull(),
  isActive: boolean().default(true).notNull(),
  userId: text()
    .unique()
    .references(() => user.id, { onDelete: "restrict" }),
  ...timestamps,
});

export type Player = typeof players.$inferSelect;
