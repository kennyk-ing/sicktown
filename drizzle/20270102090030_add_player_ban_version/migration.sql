ALTER TABLE "players" ADD COLUMN "ban_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_ban_version" CHECK ("ban_version" >= 1);