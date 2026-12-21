ALTER TABLE "chip_bonus_options" RENAME TO "bonus_options";
--> statement-breakpoint

ALTER TABLE "bonus_options"
RENAME CONSTRAINT "chip_bonus_options_pkey"
TO "bonus_options_pkey";
--> statement-breakpoint

ALTER TABLE "bonus_options"
RENAME CONSTRAINT "chip_bonus_options_ruleset_id_rulesets_id_fkey"
TO "bonus_options_ruleset_id_rulesets_id_fkey";
--> statement-breakpoint

ALTER TABLE "bonus_options"
RENAME CONSTRAINT "chip_bonus_options_name"
TO "bonus_options_name";
--> statement-breakpoint

ALTER TABLE "bonus_options"
RENAME CONSTRAINT "chip_bonus_options_chips"
TO "bonus_options_chips";
--> statement-breakpoint

ALTER INDEX "chip_bonus_options_ruleset_id_name_lower_unique"
RENAME TO "bonus_options_ruleset_id_name_lower_unique";
--> statement-breakpoint

ALTER TRIGGER "protect_locked_chip_bonus_options"
ON "bonus_options"
RENAME TO "protect_locked_bonus_options";
