CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text NOT NULL,
	"target_id" text NOT NULL,
	"action" text NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"reason" text,
	CONSTRAINT "audit_logs_action" CHECK ("action" in ('roleChanged', 'accountSuspended', 'accountRestored', 'sessionsRevoked')),
	CONSTRAINT "audit_logs_reason" CHECK (char_length("reason") <= 500
        AND "reason" ~ '[^[:space:]]'),
	CONSTRAINT "audit_logs_reason_required" CHECK ("action" <> 'accountSuspended' OR "reason" IS NOT NULL),
	CONSTRAINT "audit_logs_previous_value" CHECK (jsonb_typeof("previous_value") = 'object'),
	CONSTRAINT "audit_logs_new_value" CHECK (jsonb_typeof("new_value") = 'object')
);
--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "role" SET DEFAULT 'user';--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "role" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_user_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "user"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_id_user_id_fkey" FOREIGN KEY ("target_id") REFERENCES "user"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_role" CHECK ("role" in ('user', 'scorekeeper', 'tournamentDirector', 'admin'));