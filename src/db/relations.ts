import { defineRelations } from "drizzle-orm";
import {
  account,
  authRelations,
  session,
  user,
  verification,
} from "./auth-schema";
import {
  addOnOptions,
  bonusOptions,
  payoutTiers,
  players,
  rebuyOptions,
  rulesets,
} from "./schema";

export const relations = {
  ...defineRelations(
    {
      players,
      user,
      session,
      account,
      verification,
      rulesets,
      rebuyOptions,
      addOnOptions,
      bonusOptions,
      payoutTiers,
    },
    (r) => ({
      rulesets: {
        rebuyOptions: r.many.rebuyOptions({
          from: r.rulesets.id,
          to: r.rebuyOptions.rulesetId,
        }),
        addOnOptions: r.many.addOnOptions({
          from: r.rulesets.id,
          to: r.addOnOptions.rulesetId,
        }),
        bonusOptions: r.many.bonusOptions({
          from: r.rulesets.id,
          to: r.bonusOptions.rulesetId,
        }),
        payoutTiers: r.many.payoutTiers({
          from: r.rulesets.id,
          to: r.payoutTiers.rulesetId,
        }),
      },
    }),
  ),
  ...authRelations,
};
