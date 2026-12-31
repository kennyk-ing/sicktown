CREATE TABLE "tournament_history" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"tournament_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tournament_history_action" CHECK ("action" in ('published', 'updated', 'rulesetUpdated', 'postponed', 'rescheduled', 'unpublished', 'republished', 'cancelled', 'restored')),
	CONSTRAINT "tournament_history_snapshot" CHECK (jsonb_typeof("snapshot") = 'object'),
	CONSTRAINT "tournament_history_reason" CHECK (char_length("reason") <= 500
        AND "reason" ~ '[^[:space:]]')
);
--> statement-breakpoint
CREATE TABLE "tournaments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text,
	"description" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"ruleset_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tournaments_status" CHECK ("status" in ('draft', 'scheduled', 'postponed', 'cancelled')),
	CONSTRAINT "tournaments_name" CHECK ("name" ~ '[^[:space:]]'),
	CONSTRAINT "tournaments_description" CHECK ("description" ~ '[^[:space:]]'),
	CONSTRAINT "tournaments_schedule" CHECK ("status" = 'draft' OR "scheduled_at" IS NOT NULL),
	CONSTRAINT "tournaments_ruleset" CHECK ("status" = 'draft' OR "ruleset_id" IS NOT NULL),
	CONSTRAINT "tournaments_version" CHECK ("version" >= 1)
);
--> statement-breakpoint
CREATE INDEX "tournament_history_tournament_id_created_at_idx" ON "tournament_history" ("tournament_id","created_at");--> statement-breakpoint
CREATE INDEX "tournaments_ruleset_id_idx" ON "tournaments" ("ruleset_id");--> statement-breakpoint
ALTER TABLE "tournament_history" ADD CONSTRAINT "tournament_history_tournament_id_tournaments_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tournament_history" ADD CONSTRAINT "tournament_history_actor_id_user_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "user"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_ruleset_id_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "rulesets"("id") ON DELETE RESTRICT;