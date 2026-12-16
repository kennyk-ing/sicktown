CREATE TABLE "add_on_options" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ruleset_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"amount" integer NOT NULL,
	"vip_contribution" integer NOT NULL,
	"chips" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "add_on_options_name" CHECK (btrim("name") <> ''),
	CONSTRAINT "add_on_options_amount" CHECK ("amount" >= 0),
	CONSTRAINT "add_on_options_vip_contribution" CHECK ("vip_contribution" between 0 and "amount"),
	CONSTRAINT "add_on_options_chips" CHECK ("chips" > 0)
);
--> statement-breakpoint
CREATE TABLE "chip_bonus_options" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ruleset_id" uuid NOT NULL,
	"name" text NOT NULL,
	"chips" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chip_bonus_options_name" CHECK (btrim("name") <> ''),
	CONSTRAINT "chip_bonus_options_chips" CHECK ("chips" > 0)
);
--> statement-breakpoint
CREATE TABLE "payout_tiers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ruleset_id" uuid NOT NULL,
	"minimum_players" integer NOT NULL,
	"payout_basis_points" integer[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payout_tiers_ruleset_id_minimum_players_unique" UNIQUE("ruleset_id","minimum_players"),
	CONSTRAINT "payout_tiers_minimum_players" CHECK ("minimum_players" >= 2),
	CONSTRAINT "payout_tiers_dimensions" CHECK (array_ndims("payout_basis_points") = 1),
	CONSTRAINT "payout_tiers_places" CHECK (cardinality("payout_basis_points") between 1 and "minimum_players"),
	CONSTRAINT "payout_tiers_shares" CHECK ((0 < all("payout_basis_points") and 10000 >= all("payout_basis_points")) is true),
	CONSTRAINT "payout_tiers_total" CHECK (public.payout_total_bps("payout_basis_points") = 10000)
);
--> statement-breakpoint
CREATE TABLE "rebuy_options" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ruleset_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"amount" integer NOT NULL,
	"vip_contribution" integer NOT NULL,
	"chips" integer NOT NULL,
	"counts_toward_tournament_limit" boolean NOT NULL,
	"counts_toward_season_limit" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rebuy_options_name" CHECK (btrim("name") <> ''),
	CONSTRAINT "rebuy_options_amount" CHECK ("amount" >= 0),
	CONSTRAINT "rebuy_options_vip_contribution" CHECK ("vip_contribution" between 0 and "amount"),
	CONSTRAINT "rebuy_options_chips" CHECK ("chips" > 0)
);
--> statement-breakpoint
CREATE TABLE "rulesets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"description" text,
	"player_capacity" integer NOT NULL,
	"waitlist_capacity" integer NOT NULL,
	"buy_in_amount" integer NOT NULL,
	"buy_in_vip_contribution" integer NOT NULL,
	"buy_in_chips" integer NOT NULL,
	"rebuy_limit" integer,
	"locked_at" timestamp with time zone,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rulesets_name" CHECK (btrim("name") <> ''),
	CONSTRAINT "rulesets_capacity" CHECK ("player_capacity" >= 2),
	CONSTRAINT "rulesets_waitlist" CHECK ("waitlist_capacity" >= 0),
	CONSTRAINT "rulesets_buy_in" CHECK ("buy_in_amount" >= 0),
	CONSTRAINT "rulesets_vip_contribution" CHECK ("buy_in_vip_contribution" between 0 and "buy_in_amount"),
	CONSTRAINT "rulesets_chips" CHECK ("buy_in_chips" > 0),
	CONSTRAINT "rulesets_rebuy_limit" CHECK ("rebuy_limit" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "add_on_options_ruleset_id_name_lower_unique" ON "add_on_options" ("ruleset_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "chip_bonus_options_ruleset_id_name_lower_unique" ON "chip_bonus_options" ("ruleset_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "rebuy_options_ruleset_id_name_lower_unique" ON "rebuy_options" ("ruleset_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "rulesets_name_lower_unique" ON "rulesets" (lower("name"));--> statement-breakpoint
ALTER TABLE "add_on_options" ADD CONSTRAINT "add_on_options_ruleset_id_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "rulesets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chip_bonus_options" ADD CONSTRAINT "chip_bonus_options_ruleset_id_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "rulesets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "payout_tiers" ADD CONSTRAINT "payout_tiers_ruleset_id_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "rulesets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rebuy_options" ADD CONSTRAINT "rebuy_options_ruleset_id_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "rulesets"("id") ON DELETE CASCADE;