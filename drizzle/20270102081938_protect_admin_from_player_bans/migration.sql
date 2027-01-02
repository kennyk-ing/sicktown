CREATE OR REPLACE FUNCTION public.protect_last_admin()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'user' THEN
    -- Only changes that remove an active administrator need checking.
    IF OLD.role <> 'admin' OR OLD.banned IS TRUE THEN
      RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE'
      AND NEW.role = 'admin'
      AND NEW.banned IS NOT TRUE THEN
      RETURN NULL;
    END IF;
  END IF;

  -- The availability check requires a fresh snapshot after acquiring the lock.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Administrator removal requires READ COMMITTED isolation';
  END IF;

  -- Account changes and player bans must use the same lock.
  -- Otherwise two concurrent changes could remove both remaining administrators.
  PERFORM pg_advisory_xact_lock(1, 1);

  IF TG_TABLE_NAME = 'players' THEN
    -- Banning a regular player cannot remove an administrator.
    IF NOT EXISTS (
      SELECT 1
      FROM public."user"
      WHERE id = NEW.user_id
        AND role = 'admin'
        AND banned IS NOT TRUE
    ) THEN
      RETURN NULL;
    END IF;
  END IF;

  -- An administrator without a player profile is still eligible.
  IF NOT EXISTS (
    SELECT 1
    FROM public."user" AS u
    LEFT JOIN public.players AS p ON p.user_id = u.id
    WHERE u.role = 'admin'
      AND u.banned IS NOT TRUE
      AND p.banned_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot remove the last active administrator'
      USING ERRCODE = 'restrict_violation',
            CONSTRAINT = 'last_active_admin';
  END IF;

  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER protect_last_admin
AFTER INSERT OR UPDATE OF banned_at, user_id ON public.players
FOR EACH ROW
WHEN (NEW.banned_at IS NOT NULL AND NEW.user_id IS NOT NULL)
EXECUTE FUNCTION public.protect_last_admin();
