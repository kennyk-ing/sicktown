import { createServerFn } from "@tanstack/react-start";
import { idSchema } from "#/lib/validation";
import { createPlayerSchema, updatePlayerSchema } from "./schemas";
import * as playerService from "./service.server";

export const listPlayers = createServerFn().handler(() =>
  playerService.listPlayers(),
);

export const findPlayerById = createServerFn()
  .validator(idSchema)
  .handler(({ data }) => playerService.findPlayerById(data));

export const createPlayer = createServerFn({ method: "POST" })
  .validator(createPlayerSchema)
  .handler(({ data }) => playerService.createPlayer(data));

export const updatePlayer = createServerFn({ method: "POST" })
  .validator(updatePlayerSchema)
  .handler(({ data }) => playerService.updatePlayer(data));
