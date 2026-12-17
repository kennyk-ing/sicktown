-- Return the administrative roles held by an active account.
CREATE FUNCTION public.active_admin_roles(
  assigned_roles text,
  banned boolean
)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN banned IS TRUE THEN ARRAY[]::text[]

    WHEN assigned_roles IN (
      'admin,leagueAdmin',
      'leagueAdmin,admin'
    ) THEN ARRAY['admin', 'leagueAdmin']

    WHEN assigned_roles IN (
      'admin',
      'admin,tournamentDirector',
      'tournamentDirector,admin',
      'admin,scorekeeper',
      'scorekeeper,admin'
    ) THEN ARRAY['admin']

    WHEN assigned_roles = 'leagueAdmin' THEN ARRAY['leagueAdmin']

    ELSE ARRAY[]::text[]
  END;
$$;
--> statement-breakpoint

-- Prevent the removal of the last active administrator of either role.
CREATE FUNCTION public.protect_last_admins()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  previous_roles text[];
  current_roles text[] := ARRAY[]::text[];
  admin_role text;
BEGIN
  previous_roles := public.active_admin_roles(OLD.role, OLD.banned);

  IF TG_OP = 'UPDATE' THEN
    current_roles := public.active_admin_roles(NEW.role, NEW.banned);
  END IF;

  -- Skip changes that preserve all existing administrative privileges.
  IF previous_roles <@ current_roles THEN
    RETURN NULL;
  END IF;

  -- The availability check requires a fresh snapshot after acquiring the lock.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Administrator removal requires READ COMMITTED isolation';
  END IF;

  -- Serialize operations that remove administrative privileges.
  PERFORM pg_advisory_xact_lock(1, 1);

  FOREACH admin_role IN ARRAY previous_roles LOOP
    IF admin_role = ANY(current_roles) THEN
      CONTINUE;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public."user" AS u
      WHERE admin_role = ANY(public.active_admin_roles(u.role, u.banned))
    ) THEN
      RAISE EXCEPTION 'Cannot remove the last active %', admin_role
        USING ERRCODE = 'restrict_violation',
              CONSTRAINT = 'last_active_admin';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Protect administrative availability when accounts change or are deleted.
CREATE TRIGGER protect_last_admins
AFTER UPDATE OF role, banned OR DELETE ON public."user"
FOR EACH ROW
EXECUTE FUNCTION public.protect_last_admins();
