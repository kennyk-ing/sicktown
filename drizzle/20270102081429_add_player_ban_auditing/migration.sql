ALTER TABLE "audit_logs" ADD COLUMN "target_player_id" uuid;--> statement-breakpoint
ALTER TABLE "audit_logs" ALTER COLUMN "target_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_player_id_players_id_fkey" FOREIGN KEY ("target_player_id") REFERENCES "players"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target" CHECK (CASE
        WHEN "action" IN ('playerBanned', 'playerReinstated')
          THEN "target_player_id" IS NOT NULL AND "target_id" IS NULL
        ELSE "target_id" IS NOT NULL AND "target_player_id" IS NULL
      END);--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_action", ADD CONSTRAINT "audit_logs_action" CHECK ("action" in ('roleChanged', 'accountSuspended', 'accountRestored', 'playerBanned', 'playerReinstated'));--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_reason_required", ADD CONSTRAINT "audit_logs_reason_required" CHECK ("action" NOT IN ('accountSuspended', 'playerBanned', 'playerReinstated') OR "reason" IS NOT NULL);