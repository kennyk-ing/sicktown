import { notFound } from "@tanstack/react-router";
import { idSchema } from "#/lib/validation";
import { findRulesetById } from "./api";

export async function loadRuleset(rulesetId: string) {
  const parsedId = idSchema.safeParse(rulesetId);

  if (!parsedId.success) {
    throw notFound();
  }

  const ruleset = await findRulesetById({
    data: parsedId.data,
  });

  if (!ruleset) {
    throw notFound();
  }

  return ruleset;
}
