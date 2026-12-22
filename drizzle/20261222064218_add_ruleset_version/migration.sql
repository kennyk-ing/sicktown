ALTER TABLE "rulesets" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "rulesets" ADD CONSTRAINT "rulesets_version" CHECK ("version" >= 1);