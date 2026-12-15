import { defineRelations } from "drizzle-orm";
import {
  account,
  authRelations,
  session,
  user,
  verification,
} from "./auth-schema";
import { players } from "./schema";

export const relations = {
  ...defineRelations({
    players,
    user,
    session,
    account,
    verification,
  }),
  ...authRelations,
};
