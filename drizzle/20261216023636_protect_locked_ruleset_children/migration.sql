-- Protect configuration belonging to locked tournament rulesets.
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
    FROM public.tournament_rulesets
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

CREATE TRIGGER protect_locked_rebuy_types
BEFORE INSERT OR UPDATE OR DELETE ON public.ruleset_rebuy_types
FOR EACH ROW
EXECUTE FUNCTION public.protect_locked_ruleset_child();

--> statement-breakpoint

CREATE TRIGGER protect_locked_add_on_types
BEFORE INSERT OR UPDATE OR DELETE ON public.ruleset_add_on_types
FOR EACH ROW
EXECUTE FUNCTION public.protect_locked_ruleset_child();

--> statement-breakpoint

CREATE TRIGGER protect_locked_chip_bonus_types
BEFORE INSERT OR UPDATE OR DELETE ON public.ruleset_chip_bonus_types
FOR EACH ROW
EXECUTE FUNCTION public.protect_locked_ruleset_child();

--> statement-breakpoint

CREATE TRIGGER protect_locked_payout_tiers
BEFORE INSERT OR UPDATE OR DELETE ON public.ruleset_payout_tiers
FOR EACH ROW
EXECUTE FUNCTION public.protect_locked_ruleset_child();
