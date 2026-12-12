import { createServerFn } from "@tanstack/react-start";
import { createPlayerSchema } from "./schemas";
import * as playerService from "./service.server";

export const listPlayers = createServerFn().handler(() => {
  return playerService.listPlayers();
});

export const createPlayer = createServerFn({ method: "POST" })
  .validator(createPlayerSchema)
  .handler(({ data }) => playerService.createPlayer(data));
