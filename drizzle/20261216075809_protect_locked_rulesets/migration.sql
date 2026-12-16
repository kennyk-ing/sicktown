-- Protect rulesets that have previously been published.
CREATE FUNCTION public.protect_locked_ruleset()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  allowed_row public.rulesets%ROWTYPE;
BEGIN
  -- Locked rulesets must remain available for historical records.
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Cannot delete locked ruleset %', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;

  -- Allow retirement, restoration, and timestamp maintenance.
  allowed_row := OLD;
  allowed_row.retired_at := NEW.retired_at;
  allowed_row.updated_at := NEW.updated_at;

  -- Reject changes to every other column, including locked_at.
  IF NEW IS DISTINCT FROM allowed_row THEN
    RAISE EXCEPTION 'Cannot modify locked ruleset %', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Apply protection only to rulesets that are already locked.
CREATE TRIGGER protect_locked_ruleset
BEFORE UPDATE OR DELETE ON public.rulesets
FOR EACH ROW
WHEN (OLD.locked_at IS NOT NULL)
EXECUTE FUNCTION public.protect_locked_ruleset();
--> statement-breakpoint

-- Protect configuration belonging to locked rulesets.
CREATE FUNCTION public.protect_locked_ruleset_child()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent RECORD;
  old_ruleset_id uuid;
  new_ruleset_id uuid;
BEGIN
  -- INSERT has no previous parent.
  IF TG_OP <> 'INSERT' THEN
    old_ruleset_id := OLD.ruleset_id;
  END IF;

  -- DELETE has no destination parent.
  IF TG_OP <> 'DELETE' THEN
    new_ruleset_id := NEW.ruleset_id;
  END IF;

  -- Check both parents when moving records between rulesets.
  -- Acquire locks in a consistent order to reduce deadlock risk.
  FOR parent IN
    SELECT id, locked_at
    FROM public.rulesets
    WHERE id IN (old_ruleset_id, new_ruleset_id)
    ORDER BY id
    FOR SHARE
  LOOP
    IF parent.locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot modify % for locked ruleset %',
        TG_TABLE_NAME, parent.id
        USING ERRCODE = 'restrict_violation';
    END IF;
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

--> statement-breakpoint

CREATE TRIGGER protect_locked_rebuy_options
BEFORE INSERT OR UPDATE OR DELETE ON public.rebuy_options
FOR EACH ROW
EXECUTE FUNCTION public.protect_locked_ruleset_child();

--> statement-breakpoint

CREATE TRIGGER protect_locked_add_on_options
BEFORE INSERT OR UPDATE OR DELETE ON public.add_on_options
FOR EACH ROW
EXECUTE FUNCTION public.protect_locked_ruleset_child();

--> statement-breakpoint

CREATE TRIGGER protect_locked_chip_bonus_options
BEFORE INSERT OR UPDATE OR DELETE ON public.chip_bonus_options
FOR EACH ROW
EXECUTE FUNCTION public.protect_locked_ruleset_child();

--> statement-breakpoint

CREATE TRIGGER protect_locked_payout_tiers
BEFORE INSERT OR UPDATE OR DELETE ON public.payout_tiers
FOR EACH ROW
EXECUTE FUNCTION public.protect_locked_ruleset_child();
