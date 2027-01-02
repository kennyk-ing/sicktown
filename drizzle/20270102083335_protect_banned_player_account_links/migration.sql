CREATE FUNCTION public.protect_banned_player_account_link()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS NULL OR NEW.banned_at IS NULL THEN
      RETURN NEW;
    END IF;
  ELSE
    -- Ordinary player edits and ban changes preserve the account link.
    IF NEW.user_id IS NOT DISTINCT FROM OLD.user_id THEN
      RETURN NEW;
    END IF;

    -- Reinstate the player before changing their account association.
    IF OLD.banned_at IS NULL AND NEW.banned_at IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'Cannot change the account linked to a banned player'
    USING ERRCODE = 'restrict_violation',
          CONSTRAINT = 'banned_player_account_link';
END;
$$;
--> statement-breakpoint

CREATE TRIGGER protect_banned_player_account_link
BEFORE INSERT OR UPDATE OF user_id ON public.players
FOR EACH ROW
EXECUTE FUNCTION public.protect_banned_player_account_link();
