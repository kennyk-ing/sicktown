import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { requireAuth, requirePermission } from "#/auth/middleware";
import { idSchema } from "#/lib/validation";
import * as playerAccountService from "./account.server";
import * as playerBanService from "./bans.server";
import {
  changePlayerAccountRoleSchema,
  createPlayerSchema,
  setPlayerAccountSuspendedSchema,
  setPlayerBannedSchema,
  updatePlayerSchema,
} from "./schemas";
import * as playerService from "./service.server";

export const listPlayers = createServerFn()
  .middleware([requireAuth])
  .handler(() => playerService.listPlayers());

export const findPlayerById = createServerFn()
  .middleware([requireAuth])
  .validator(idSchema)
  .handler(({ data }) => playerService.findPlayerById(data));

export const createPlayer = createServerFn({ method: "POST" })
  .middleware([requirePermission({ player: ["create"] })])
  .validator(createPlayerSchema)
  .handler(({ data }) => playerService.createPlayer(data));

export const updatePlayer = createServerFn({ method: "POST" })
  .middleware([requirePermission({ player: ["update"] })])
  .validator(updatePlayerSchema)
  .handler(({ data }) => playerService.updatePlayer(data));

export const findPlayerBanDetails = createServerFn()
  .middleware([requirePermission({ player: ["ban"] })])
  .validator(idSchema)
  .handler(({ data }) => playerBanService.findPlayerBanDetails(data));

export const setPlayerBanned = createServerFn({ method: "POST" })
  .middleware([requirePermission({ player: ["ban"] })])
  .validator(setPlayerBannedSchema)
  .handler(({ data, context }) =>
    playerBanService.setPlayerBanned(data, context.user),
  );

export const findPlayerAccount = createServerFn()
  .middleware([requirePermission({ account: ["view"] })])
  .validator(idSchema)
  .handler(({ data }) => playerAccountService.findPlayerAccount(data));

export const setPlayerAccountSuspended = createServerFn({ method: "POST" })
  .middleware([requirePermission({ user: ["ban"] })])
  .validator(setPlayerAccountSuspendedSchema)
  .handler(({ data, context }) =>
    playerAccountService.setPlayerAccountSuspended(
      data,
      context.user,
      getRequestHeaders(),
    ),
  );

export const revokePlayerSessions = createServerFn({ method: "POST" })
  .middleware([requirePermission({ session: ["revoke"] })])
  .validator(idSchema)
  .handler(({ data, context }) =>
    playerAccountService.revokePlayerSessions(
      data,
      context.user,
      getRequestHeaders(),
    ),
  );

export const changePlayerAccountRole = createServerFn({ method: "POST" })
  .middleware([requirePermission({ user: ["set-role"] })])
  .validator(changePlayerAccountRoleSchema)
  .handler(({ data, context }) =>
    playerAccountService.changePlayerAccountRole(
      data,
      context.user,
      getRequestHeaders(),
    ),
  );
