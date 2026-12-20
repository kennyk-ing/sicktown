CREATE FUNCTION public.protect_last_admin()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Only changes that remove an active administrator need checking.
  IF OLD.role <> 'admin' OR OLD.banned IS TRUE THEN
    RETURN NULL;
  END IF;

  -- The administrator remains active after the update.
  IF TG_OP = 'UPDATE'
    AND NEW.role = 'admin'
    AND NEW.banned IS NOT TRUE THEN
    RETURN NULL;
  END IF;

  -- The availability check requires a fresh snapshot after acquiring the lock.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Administrator removal requires READ COMMITTED isolation';
  END IF;

  -- Prevent two administrators from being removed concurrently
  -- when each transaction would otherwise see the other as active.
  PERFORM pg_advisory_xact_lock(1, 1);

  IF NOT EXISTS (
    SELECT 1
    FROM public."user"
    WHERE role = 'admin'
      AND banned IS NOT TRUE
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
AFTER UPDATE OF role, banned OR DELETE ON public."user"
FOR EACH ROW
EXECUTE FUNCTION public.protect_last_admin();
