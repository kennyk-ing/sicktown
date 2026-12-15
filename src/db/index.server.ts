import { drizzle } from "drizzle-orm/node-postgres";
import { env } from "#/env.server";
import { relations } from "./relations";

export const db = drizzle(env.DATABASE_URL, {
  relations,
});
