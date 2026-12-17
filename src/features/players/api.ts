import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import {
  requireAdmin,
  requireAuth,
  requirePermission,
} from "#/auth/middleware";
import { idSchema } from "#/lib/validation";
import * as playerAccountService from "./account.server";
import {
  createPlayerSchema,
  setPlayerAccountSuspendedSchema,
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

export const findPlayerAccount = createServerFn()
  .middleware([requirePermission({ account: ["view"] })])
  .validator(idSchema)
  .handler(({ data }) => playerAccountService.findPlayerAccount(data));

export const setPlayerAccountSuspended = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(setPlayerAccountSuspendedSchema)
  .handler(({ data }) =>
    playerAccountService.setPlayerAccountSuspended(data, getRequestHeaders()),
  );
