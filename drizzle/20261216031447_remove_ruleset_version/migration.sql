ALTER TABLE "tournament_rulesets" DROP CONSTRAINT "tournament_rulesets_name_version_unique";--> statement-breakpoint
ALTER TABLE "tournament_rulesets" DROP CONSTRAINT "ruleset_version";--> statement-breakpoint
ALTER TABLE "tournament_rulesets" DROP COLUMN "version";--> statement-breakpoint
ALTER TABLE "tournament_rulesets" ADD CONSTRAINT "tournament_rulesets_name_unique" UNIQUE("name");