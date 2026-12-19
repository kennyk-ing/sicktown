ALTER TABLE "session" ADD COLUMN "league_admin_elevated" boolean DEFAULT false NOT NULL;
--> statement-breakpoint

-- Require currently elevated administrators to sign in again
-- under the new three-hour session policy.
DELETE FROM "session"
WHERE "league_admin_elevated_until" > now();
--> statement-breakpoint

ALTER TABLE "session" DROP COLUMN "league_admin_elevated_until";
