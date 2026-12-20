BEGIN;

DO $$
DECLARE
  regular_id uuid;
  freezeout_id uuid;
  previous_id uuid;
BEGIN
  IF current_database() <> 'sicktown' OR current_user <> 'sicktown' THEN
    RAISE EXCEPTION 'Expected the local sicktown development database';
  END IF;

  INSERT INTO rulesets (
    name,
    description,
    minimum_players,
    player_capacity,
    waitlist_capacity,
    buy_in_amount,
    buy_in_vip_contribution,
    buy_in_chips,
    rebuy_limit
  )
  VALUES (
    'Regular Season',
    'Standard tournament rules for regular season play.',
    12, 24, 6, 50, 10, 10000, 1
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO regular_id;

  IF regular_id IS NOT NULL THEN
    INSERT INTO rebuy_options (
      ruleset_id,
      name,
      amount,
      vip_contribution,
      chips,
      counts_toward_tournament_limit,
      counts_toward_season_limit
    )
    VALUES
      (regular_id, 'Standard', 40, 0, 10000, true, true),
      (regular_id, 'J-buy', 60, 10, 10000, true, false),
      (regular_id, 'Royalty Rebuy', 80, 20, 10000, false, false);

    INSERT INTO add_on_options (
      ruleset_id, name, amount, vip_contribution, chips
    )
    VALUES
      (regular_id, 'Standard', 20, 5, 5000);

    INSERT INTO chip_bonus_options (ruleset_id, name, chips)
    VALUES
      (regular_id, 'Early Arrival', 500),
      (regular_id, 'High Hand', 1000);

    INSERT INTO payout_tiers (
      ruleset_id, minimum_players, payout_basis_points
    )
    VALUES
      (regular_id, 12, ARRAY[6000, 4000]),
      (regular_id, 16, ARRAY[5000, 3000, 2000]),
      (regular_id, 20, ARRAY[4000, 3000, 2000, 1000]);
  END IF;

  INSERT INTO rulesets (
    name,
    description,
    minimum_players,
    player_capacity,
    waitlist_capacity,
    buy_in_amount,
    buy_in_vip_contribution,
    buy_in_chips,
    rebuy_limit
  )
  VALUES (
    'Freezeout',
    'Single entry with no rebuys or add-ons.',
    6, 20, 0, 75, 0, 20000, 0
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO freezeout_id;

  IF freezeout_id IS NOT NULL THEN
    INSERT INTO payout_tiers (
      ruleset_id, minimum_players, payout_basis_points
    )
    VALUES
      (freezeout_id, 6, ARRAY[7000, 3000]),
      (freezeout_id, 12, ARRAY[5000, 3000, 2000]);
  END IF;

  INSERT INTO rulesets (
    name,
    description,
    minimum_players,
    player_capacity,
    waitlist_capacity,
    buy_in_amount,
    buy_in_vip_contribution,
    buy_in_chips,
    rebuy_limit
  )
  VALUES (
    'VIP Satellite',
    'Winner qualifies for the final VIP tournament seat.',
    4, 20, 0, 40, 40, 10000, 0
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO rulesets (
    name,
    description,
    minimum_players,
    player_capacity,
    waitlist_capacity,
    buy_in_amount,
    buy_in_vip_contribution,
    buy_in_chips,
    rebuy_limit,
    retired_at
  )
  VALUES (
    'Previous Season',
    'Rules used during the previous season.',
    10, 20, 4, 40, 5, 8000, 0, now()
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO previous_id;

  IF previous_id IS NOT NULL THEN
    INSERT INTO payout_tiers (
      ruleset_id, minimum_players, payout_basis_points
    )
    VALUES
      (previous_id, 10, ARRAY[5000, 3000, 2000]);
  END IF;
END;
$$;

COMMIT;
