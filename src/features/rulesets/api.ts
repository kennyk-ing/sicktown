import { createServerFn } from "@tanstack/react-start";
import { requirePermission } from "#/auth/middleware";
import { idSchema } from "#/lib/validation";
import { rulesetInputSchema, updateRulesetSchema } from "./schemas";
import * as rulesetService from "./service.server";

export const listRulesets = createServerFn()
  .middleware([requirePermission({ ruleset: ["manage"] })])
  .handler(() => rulesetService.listRulesets());

export const findRulesetById = createServerFn()
  .middleware([requirePermission({ ruleset: ["manage"] })])
  .validator(idSchema)
  .handler(({ data }) => rulesetService.findRulesetById(data));

export const createRuleset = createServerFn({ method: "POST" })
  .middleware([requirePermission({ ruleset: ["manage"] })])
  .validator(rulesetInputSchema)
  .handler(({ data }) => rulesetService.createRuleset(data));

export const updateRuleset = createServerFn({ method: "POST" })
  .middleware([requirePermission({ ruleset: ["manage"] })])
  .validator(updateRulesetSchema)
  .handler(({ data }) => rulesetService.updateRuleset(data));
