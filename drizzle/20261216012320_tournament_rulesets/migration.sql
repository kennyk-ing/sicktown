CREATE TABLE "ruleset_add_on_types" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ruleset_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"amount" integer NOT NULL,
	"vip_contribution" integer NOT NULL,
	"chips" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ruleset_add_on_types_ruleset_id_name_unique" UNIQUE("ruleset_id","name"),
	CONSTRAINT "add_on_type_name" CHECK (btrim("name") <> ''),
	CONSTRAINT "add_on_type_amount" CHECK ("amount" >= 0),
	CONSTRAINT "add_on_type_vip_contribution" CHECK ("vip_contribution" between 0 and "amount"),
	CONSTRAINT "add_on_type_chips" CHECK ("chips" > 0)
);
--> statement-breakpoint
CREATE TABLE "ruleset_chip_bonus_types" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ruleset_id" uuid NOT NULL,
	"name" text NOT NULL,
	"chips" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ruleset_chip_bonus_types_ruleset_id_name_unique" UNIQUE("ruleset_id","name"),
	CONSTRAINT "chip_bonus_type_name" CHECK (btrim("name") <> ''),
	CONSTRAINT "chip_bonus_type_chips" CHECK ("chips" > 0)
);
--> statement-breakpoint
CREATE TABLE "ruleset_payout_tiers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ruleset_id" uuid NOT NULL,
	"minimum_players" integer NOT NULL,
	"payout_basis_points" integer[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ruleset_payout_tiers_ruleset_id_minimum_players_unique" UNIQUE("ruleset_id","minimum_players"),
	CONSTRAINT "payout_tier_minimum_players" CHECK ("minimum_players" >= 2),
	CONSTRAINT "payout_tier_dimensions" CHECK (array_ndims("payout_basis_points") = 1),
	CONSTRAINT "payout_tier_places" CHECK (cardinality("payout_basis_points") between 1 and "minimum_players"),
	CONSTRAINT "payout_tier_shares" CHECK ((0 < all("payout_basis_points") and 10000 >= all("payout_basis_points")) is true),
	CONSTRAINT "payout_tier_total" CHECK (public.payout_total_bps("payout_basis_points") = 10000)
);
--> statement-breakpoint
CREATE TABLE "ruleset_rebuy_types" (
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
	CONSTRAINT "ruleset_rebuy_types_ruleset_id_name_unique" UNIQUE("ruleset_id","name"),
	CONSTRAINT "rebuy_type_name" CHECK (btrim("name") <> ''),
	CONSTRAINT "rebuy_type_amount" CHECK ("amount" >= 0),
	CONSTRAINT "rebuy_type_vip_contribution" CHECK ("vip_contribution" between 0 and "amount"),
	CONSTRAINT "rebuy_type_chips" CHECK ("chips" > 0)
);
--> statement-breakpoint
CREATE TABLE "tournament_rulesets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"description" text,
	"version" integer NOT NULL,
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
	CONSTRAINT "tournament_rulesets_name_version_unique" UNIQUE("name","version"),
	CONSTRAINT "ruleset_name" CHECK (btrim("name") <> ''),
	CONSTRAINT "ruleset_version" CHECK ("version" >= 1),
	CONSTRAINT "ruleset_capacity" CHECK ("player_capacity" >= 2),
	CONSTRAINT "ruleset_waitlist" CHECK ("waitlist_capacity" >= 0),
	CONSTRAINT "ruleset_buy_in" CHECK ("buy_in_amount" >= 0),
	CONSTRAINT "ruleset_vip_contribution" CHECK ("buy_in_vip_contribution" between 0 and "buy_in_amount"),
	CONSTRAINT "ruleset_chips" CHECK ("buy_in_chips" > 0),
	CONSTRAINT "ruleset_rebuy_limit" CHECK ("rebuy_limit" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ruleset_add_on_types" ADD CONSTRAINT "ruleset_add_on_types_ruleset_id_tournament_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "tournament_rulesets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ruleset_chip_bonus_types" ADD CONSTRAINT "ruleset_chip_bonus_types_ruleset_id_tournament_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "tournament_rulesets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ruleset_payout_tiers" ADD CONSTRAINT "ruleset_payout_tiers_ruleset_id_tournament_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "tournament_rulesets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ruleset_rebuy_types" ADD CONSTRAINT "ruleset_rebuy_types_ruleset_id_tournament_rulesets_id_fkey" FOREIGN KEY ("ruleset_id") REFERENCES "tournament_rulesets"("id") ON DELETE CASCADE;