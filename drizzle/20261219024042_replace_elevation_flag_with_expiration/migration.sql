ALTER TABLE "session" ADD COLUMN "league_admin_elevated_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session" DROP COLUMN "league_admin_elevated";