CREATE FUNCTION public.prevent_banned_player_session()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  player_banned_at timestamptz;
BEGIN
  -- Hold a shared lock until session creation commits. A concurrent ban
  -- must either finish first or wait and revoke the newly created session.
  SELECT banned_at
  INTO player_banned_at
  FROM public.players
  WHERE user_id = NEW.user_id
  FOR SHARE;

  -- Accounts without a player profile, including the bootstrap
  -- administrator, are unaffected by player bans.
  IF player_banned_at IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot create a session for a banned player'
      USING ERRCODE = 'restrict_violation',
            CONSTRAINT = 'player_banned';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER prevent_banned_player_session
BEFORE INSERT OR UPDATE OF user_id ON public.session
FOR EACH ROW
EXECUTE FUNCTION public.prevent_banned_player_session();
