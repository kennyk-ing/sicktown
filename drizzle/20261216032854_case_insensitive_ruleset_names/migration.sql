ALTER TABLE "ruleset_add_on_types" DROP CONSTRAINT "ruleset_add_on_types_ruleset_id_name_unique";--> statement-breakpoint
ALTER TABLE "ruleset_chip_bonus_types" DROP CONSTRAINT "ruleset_chip_bonus_types_ruleset_id_name_unique";--> statement-breakpoint
ALTER TABLE "ruleset_rebuy_types" DROP CONSTRAINT "ruleset_rebuy_types_ruleset_id_name_unique";--> statement-breakpoint
ALTER TABLE "tournament_rulesets" DROP CONSTRAINT "tournament_rulesets_name_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "ruleset_add_on_types_ruleset_id_name_lower_unique" ON "ruleset_add_on_types" ("ruleset_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "ruleset_chip_bonus_types_ruleset_id_name_lower_unique" ON "ruleset_chip_bonus_types" ("ruleset_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "ruleset_rebuy_types_ruleset_id_name_lower_unique" ON "ruleset_rebuy_types" ("ruleset_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "tournament_rulesets_name_lower_unique" ON "tournament_rulesets" (lower("name"));