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
  tournamentHistory,
  tournaments,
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
      tournaments,
      tournamentHistory,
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
        tournaments: r.many.tournaments({
          from: r.rulesets.id,
          to: r.tournaments.rulesetId,
        }),
      },
      tournaments: {
        ruleset: r.one.rulesets({
          from: r.tournaments.rulesetId,
          to: r.rulesets.id,
        }),
        history: r.many.tournamentHistory({
          from: r.tournaments.id,
          to: r.tournamentHistory.tournamentId,
        }),
      },
      tournamentHistory: {
        tournament: r.one.tournaments({
          from: r.tournamentHistory.tournamentId,
          to: r.tournaments.id,
          optional: false,
        }),
        actor: r.one.user({
          from: r.tournamentHistory.actorId,
          to: r.user.id,
          optional: false,
        }),
      },
    }),
  ),
  ...authRelations,
};
