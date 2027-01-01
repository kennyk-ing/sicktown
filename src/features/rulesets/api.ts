import { createServerFn } from "@tanstack/react-start";
import { requirePermission } from "#/auth/middleware";
import { idSchema } from "#/lib/validation";
import {
  deleteRulesetSchema,
  rulesetInputSchema,
  setRulesetRetiredSchema,
  updateRulesetSchema,
} from "./schemas";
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
  .handler(({ data, context }) =>
    rulesetService.updateRuleset(data, context.user.id),
  );

export const setRulesetRetired = createServerFn({ method: "POST" })
  .middleware([requirePermission({ ruleset: ["manage"] })])
  .validator(setRulesetRetiredSchema)
  .handler(({ data }) => rulesetService.setRulesetRetired(data));

export const deleteRuleset = createServerFn({ method: "POST" })
  .middleware([requirePermission({ ruleset: ["manage"] })])
  .validator(deleteRulesetSchema)
  .handler(({ data }) => rulesetService.deleteRuleset(data));
