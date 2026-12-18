CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text NOT NULL,
	"target_id" text NOT NULL,
	"action" text NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"reason" text,
	"elevated" boolean NOT NULL,
	CONSTRAINT "audit_logs_action" CHECK ("action" in ('elevationEnabled', 'elevationDisabled', 'leagueRoleChanged', 'siteAdminGranted', 'siteAdminRevoked', 'accountSuspended', 'accountRestored', 'sessionsRevoked')),
	CONSTRAINT "audit_logs_reason" CHECK (char_length("reason") <= 500
        AND "reason" ~ '[^[:space:]]'),
	CONSTRAINT "audit_logs_reason_required" CHECK ("reason" IS NOT NULL OR NOT (
        "action" IN (
          'elevationEnabled',
          'siteAdminGranted',
          'siteAdminRevoked',
          'accountSuspended'
        )
        OR (
          "action" = 'leagueRoleChanged'
          AND "actor_id" = "target_id"
          AND "elevated"
        )
      )),
	CONSTRAINT "audit_logs_previous_value" CHECK (jsonb_typeof("previous_value") = 'object'),
	CONSTRAINT "audit_logs_new_value" CHECK (jsonb_typeof("new_value") = 'object'),
	CONSTRAINT "audit_logs_elevation_target" CHECK ("action" NOT IN ('elevationEnabled', 'elevationDisabled')
        OR "actor_id" = "target_id")
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_user_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "user"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_id_user_id_fkey" FOREIGN KEY ("target_id") REFERENCES "user"("id") ON DELETE RESTRICT;