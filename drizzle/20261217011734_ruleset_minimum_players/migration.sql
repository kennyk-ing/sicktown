ALTER TABLE "rulesets" ADD COLUMN "minimum_players" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "rulesets" ADD CONSTRAINT "rulesets_minimum_players" CHECK ("minimum_players" >= 2);--> statement-breakpoint
ALTER TABLE "rulesets" DROP CONSTRAINT "rulesets_capacity", ADD CONSTRAINT "rulesets_capacity" CHECK ("player_capacity" >= "minimum_players");