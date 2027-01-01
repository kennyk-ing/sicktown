BEGIN;

DO $$
DECLARE
  admin_id text;
  sample_ruleset_id uuid;
  tournament_id_value uuid;
  game record;
  snapshot_value jsonb;
  ruleset_value jsonb;
  game_date timestamptz;
BEGIN
  IF current_database() <> 'sicktown' OR current_user <> 'sicktown' THEN
    RAISE EXCEPTION 'Expected the local sicktown development database';
  END IF;

  SELECT id INTO admin_id
  FROM "user"
  WHERE role = 'admin'
  ORDER BY "created_at", id
  LIMIT 1;

  IF admin_id IS NULL THEN
    RAISE EXCEPTION 'Create an administrator before seeding tournaments';
  END IF;

  -- Keep the sample configuration independent of existing rulesets.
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
    'Tournament Preview',
    'Sample configuration for reviewing tournament pages.',
    12, 30, 5, 50, 10, 10000, 1
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO sample_ruleset_id;

  IF sample_ruleset_id IS NULL THEN
    RAISE NOTICE 'Tournament Preview already exists. No records added.';
    RETURN;
  END IF;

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
    (sample_ruleset_id, 'Standard', 40, 5, 10000, true, true),
    (sample_ruleset_id, 'Royalty Rebuy', 80, 10, 10000, false, false);

  INSERT INTO add_on_options (
    ruleset_id, name, amount, vip_contribution, chips
  )
  VALUES
    (sample_ruleset_id, 'Extra chips', 20, 5, 5000);

  INSERT INTO bonus_options (ruleset_id, name, chips)
  VALUES
    (sample_ruleset_id, 'Early Arrival', 500),
    (sample_ruleset_id, 'High Hand', 1000);

  INSERT INTO payout_tiers (
    ruleset_id, minimum_players, payout_basis_points
  )
  VALUES
    (sample_ruleset_id, 12, ARRAY[6000, 4000]),
    (sample_ruleset_id, 20, ARRAY[5000, 3000, 2000]);

  -- Historical snapshots contain the standalone configuration only.
  ruleset_value := '{
    "name": "Tournament Preview",
    "description": "Sample configuration for reviewing tournament pages.",
    "playerLimits": {
      "min": 12,
      "cap": 30,
      "waitlist": 5
    },
    "buyIn": {
      "amount": 50,
      "chips": 10000
    },
    "rebuys": {
      "limit": 1,
      "options": [
        {
          "name": "Standard",
          "description": null,
          "amount": 40,
          "chips": 10000,
          "countsToward": { "tournament": true }
        },
        {
          "name": "Royalty Rebuy",
          "description": null,
          "amount": 80,
          "chips": 10000,
          "countsToward": { "tournament": false }
        }
      ]
    },
    "addOns": [
      {
        "name": "Extra chips",
        "description": null,
        "amount": 20,
        "chips": 5000
      }
    ],
    "bonuses": [
      { "name": "Early Arrival", "chips": 500 },
      { "name": "High Hand", "chips": 1000 }
    ],
    "payoutTiers": [
      { "minPlayers": 12, "basisPoints": [6000, 4000] },
      { "minPlayers": 20, "basisPoints": [5000, 3000, 2000] }
    ]
  }'::jsonb;

  -- Schedule sample games relative to today at 6 PM Pacific time.
  FOR game IN
    SELECT *
    FROM (
      VALUES
        ('Winter Classic', 'scheduled', 7,
          'Doors open at 5 PM. Please arrive early.'),
        (NULL, 'scheduled', 21, NULL),
        ('Saturday Night Poker', 'scheduled', 35,
          'Bring a snack to share.'),
        ('Spring Invitational', 'postponed', -7,
          'A replacement date will be announced.'),
        ('Holiday Special', 'cancelled', -21, NULL),
        ('Friday Night Poker', 'cancelled', -35, NULL)
    ) AS games(name, status, days_from_today, description)
  LOOP
    game_date := (
      (now() AT TIME ZONE 'America/Los_Angeles')::date
      + game.days_from_today
      + time '18:00'
    ) AT TIME ZONE 'America/Los_Angeles';

    INSERT INTO tournaments (
      name,
      description,
      status,
      scheduled_at,
      ruleset_id,
      version
    )
    VALUES (
      game.name,
      game.description,
      game.status,
      game_date,
      sample_ruleset_id,
      CASE WHEN game.status = 'scheduled' THEN 2 ELSE 3 END
    )
    RETURNING id INTO tournament_id_value;

    snapshot_value := jsonb_build_object(
      'schemaVersion', 1,
      'name', game.name,
      'description', game.description,
      'scheduledAt', to_char(
        game_date AT TIME ZONE 'UTC',
        'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
      ),
      'ruleset', ruleset_value
    );

    INSERT INTO tournament_history (
      tournament_id,
      actor_id,
      action,
      snapshot,
      created_at
    )
    VALUES (
      tournament_id_value,
      admin_id,
      'published',
      snapshot_value,
      now() - interval '45 days'
    );

    IF game.status IN ('postponed', 'cancelled') THEN
      INSERT INTO tournament_history (
        tournament_id,
        actor_id,
        action,
        snapshot,
        reason,
        created_at
      )
      VALUES (
        tournament_id_value,
        admin_id,
        game.status,
        snapshot_value,
        CASE
          WHEN game.status = 'postponed' THEN 'Severe weather expected.'
          ELSE 'The venue is unavailable.'
        END,
        now() - interval '40 days'
      );
    END IF;
  END LOOP;

  INSERT INTO tournaments (name, ruleset_id, scheduled_at)
  VALUES (
    'Summer Classic',
    sample_ruleset_id,
    (
      (now() AT TIME ZONE 'America/Los_Angeles')::date
      + 60
      + time '18:00'
    ) AT TIME ZONE 'America/Los_Angeles'
  );

  INSERT INTO tournaments (name)
  VALUES ('Planning draft');

  INSERT INTO tournaments DEFAULT VALUES;
END $$;

COMMIT;
