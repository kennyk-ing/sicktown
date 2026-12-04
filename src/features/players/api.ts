import { createServerFn } from "@tanstack/react-start";
import * as playerService from "./service.server";

export const listPlayers = createServerFn().handler(() => {
  return playerService.listPlayers();
});
