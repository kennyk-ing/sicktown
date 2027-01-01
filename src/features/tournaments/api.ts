import { createServerFn } from "@tanstack/react-start";
import { requireAuth, requirePermission } from "#/auth/middleware";
import { idSchema } from "#/lib/validation";
import * as lifecycleService from "./lifecycle.server";
import {
  cancelTournamentSchema,
  createTournamentSchema,
  deleteTournamentSchema,
  postponeTournamentSchema,
  publishTournamentSchema,
  rescheduleTournamentSchema,
  updateTournamentSchema,
} from "./schemas";
import * as tournamentService from "./service.server";

// The service applies draft visibility using the authenticated user's role.
export const listTournaments = createServerFn()
  .middleware([requireAuth])
  .handler(({ context }) =>
    tournamentService.listTournaments(context.user.role),
  );

export const findTournamentDetails = createServerFn()
  .middleware([requireAuth])
  .validator(idSchema)
  .handler(({ data, context }) =>
    tournamentService.findTournamentDetails(data, context.user.role),
  );

// The editor needs the underlying tournament fields, including the
// assigned ruleset ID, which are separate from player-facing details.
export const findTournamentById = createServerFn()
  .middleware([requirePermission({ tournament: ["manage"] })])
  .validator(idSchema)
  .handler(({ data, context }) =>
    tournamentService.findTournamentById(data, context.user.role),
  );

export const createTournament = createServerFn({ method: "POST" })
  .middleware([requirePermission({ tournament: ["manage"] })])
  .validator(createTournamentSchema)
  .handler(({ data }) => tournamentService.createTournament(data));

export const updateTournament = createServerFn({ method: "POST" })
  .middleware([requirePermission({ tournament: ["manage"] })])
  .validator(updateTournamentSchema)
  .handler(({ data, context }) =>
    tournamentService.updateTournament(data, context.user.id),
  );

export const publishTournament = createServerFn({ method: "POST" })
  .middleware([requirePermission({ tournament: ["manage"] })])
  .validator(publishTournamentSchema)
  .handler(({ data, context }) =>
    lifecycleService.transitionTournament(data, context.user.id),
  );

// Tournament directors may postpone a tournament without receiving
// permission to publish, reschedule, cancel or edit it.
export const postponeTournament = createServerFn({ method: "POST" })
  .middleware([requirePermission({ tournament: ["postpone"] })])
  .validator(postponeTournamentSchema)
  .handler(({ data, context }) =>
    lifecycleService.transitionTournament(data, context.user.id),
  );

export const rescheduleTournament = createServerFn({ method: "POST" })
  .middleware([requirePermission({ tournament: ["manage"] })])
  .validator(rescheduleTournamentSchema)
  .handler(({ data, context }) =>
    lifecycleService.transitionTournament(data, context.user.id),
  );

export const cancelTournament = createServerFn({ method: "POST" })
  .middleware([requirePermission({ tournament: ["manage"] })])
  .validator(cancelTournamentSchema)
  .handler(({ data, context }) =>
    lifecycleService.transitionTournament(data, context.user.id),
  );

export const deleteTournament = createServerFn({ method: "POST" })
  .middleware([requirePermission({ tournament: ["manage"] })])
  .validator(deleteTournamentSchema)
  .handler(({ data }) => lifecycleService.deleteTournament(data));

export const listEligibleRulesets = createServerFn()
  .middleware([requirePermission({ tournament: ["manage"] })])
  .handler(() => tournamentService.listEligibleRulesets());
