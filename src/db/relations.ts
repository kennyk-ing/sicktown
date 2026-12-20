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
  chipBonusOptions,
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
      chipBonusOptions,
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
        chipBonusOptions: r.many.chipBonusOptions({
          from: r.rulesets.id,
          to: r.chipBonusOptions.rulesetId,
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
