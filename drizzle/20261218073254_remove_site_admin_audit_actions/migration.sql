ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_action", ADD CONSTRAINT "audit_logs_action" CHECK ("action" in ('elevationEnabled', 'elevationDisabled', 'leagueRoleChanged', 'accountSuspended', 'accountRestored', 'sessionsRevoked'));--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_reason_required", ADD CONSTRAINT "audit_logs_reason_required" CHECK ("reason" IS NOT NULL OR NOT (
        "action" IN (
          'elevationEnabled',
          'accountSuspended'
        )
        OR (
          "action" = 'leagueRoleChanged'
          AND "actor_id" = "target_id"
          AND "elevated"
        )
      ));