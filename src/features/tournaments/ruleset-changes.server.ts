import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Transaction } from "#/db/index.server";
import { tournaments } from "#/db/schema";
import type { RulesetInput } from "#/features/rulesets/schemas";
import { recordTournamentHistory } from "./history.server";
import { isStandaloneRulesetEligible } from "./lifecycle";
import { createTournamentSnapshot, toStandaloneRuleset } from "./snapshots";

// Ignore option ordering when comparing configurations. The database
// doesn't preserve the order in which administrators enter options.
function comparableStandaloneRuleset(input: RulesetInput) {
  const ruleset = toStandaloneRuleset(input);

  const byName = (a: { name: string }, b: { name: string }) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

  // toStandaloneRuleset creates fresh arrays, so sorting here cannot
  // modify the original configuration or the submitted form values.
  ruleset.rebuys.options.sort(byName);
  ruleset.addOns.sort(byName);
  ruleset.bonuses.sort(byName);
  ruleset.payoutTiers.sort((a, b) => a.minPlayers - b.minPlayers);

  return ruleset;
}

export async function reviewRulesetChanges(
  tx: Transaction,
  rulesetId: string,
  stored: RulesetInput,
  proposed: RulesetInput,
) {
  const assignments = await tx
    .select({
      id: tournaments.id,
      name: tournaments.name,
      status: tournaments.status,
      scheduledAt: tournaments.scheduledAt,
    })
    .from(tournaments)
    .where(
      and(
        eq(tournaments.rulesetId, rulesetId),
        inArray(tournaments.status, ["draft", "scheduled", "postponed"]),
      ),
    )
    .orderBy(asc(tournaments.scheduledAt), asc(tournaments.id));

  if (assignments.length === 0) {
    return { status: "unaffected" } as const;
  }

  // A valid satellite configuration may be unsuitable for standalone
  // tournaments because their purchases always fund the prize pool.
  if (!isStandaloneRulesetEligible(proposed)) {
    return { status: "tournament-ineligible" } as const;
  }

  // Private drafts inherit changes without generating public history.
  const published = assignments.filter(
    (tournament) => tournament.status !== "draft",
  );

  // Changes to VIP contributions and season rebuy limits have no
  // effect on the rules players see at standalone tournaments.
  if (
    isDeepStrictEqual(
      comparableStandaloneRuleset(stored),
      comparableStandaloneRuleset(proposed),
    )
  ) {
    return { status: "unaffected" } as const;
  }

  // A draft-only change still invalidates old previews. Only published
  // tournaments need to appear in the administrator's confirmation.
  return {
    status: "affected",
    tournaments: published,
  } as const;
}

export async function recordRulesetChanges(
  tx: Transaction,
  rulesetId: string,
  proposed: RulesetInput,
  actorId: string,
  reason: string | null,
) {
  // The effective tournament configuration has changed. Advance each
  // version so an already-open tournament editor can detect stale data.
  const affected = await tx
    .update(tournaments)
    .set({
      version: sql`${tournaments.version} + 1`,
    })
    .where(
      and(
        eq(tournaments.rulesetId, rulesetId),
        inArray(tournaments.status, ["draft", "scheduled", "postponed"]),
      ),
    )
    .returning({
      id: tournaments.id,
      status: tournaments.status,
      name: tournaments.name,
      description: tournaments.description,
      scheduledAt: tournaments.scheduledAt,
    });

  for (const tournament of affected) {
    // Drafts need a new version but have no public history.
    if (tournament.status === "draft") continue;

    // Published tournaments must have a schedule. Missing one would
    // indicate inconsistent data and should roll back the entire edit.
    if (!tournament.scheduledAt) {
      throw new Error("Published tournament is missing its schedule");
    }

    await recordTournamentHistory(tx, {
      tournamentId: tournament.id,
      actorId,
      action: "rulesetUpdated",
      reason,
      snapshot: createTournamentSnapshot(
        {
          name: tournament.name,
          description: tournament.description,
          scheduledAt: tournament.scheduledAt,
        },
        proposed,
      ),
    });
  }
}
