-- Protect tournament rulesets that have previously been published.
CREATE FUNCTION public.protect_locked_ruleset()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  allowed_row public.tournament_rulesets%ROWTYPE;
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
BEFORE UPDATE OR DELETE ON public.tournament_rulesets
FOR EACH ROW
WHEN (OLD.locked_at IS NOT NULL)
EXECUTE FUNCTION public.protect_locked_ruleset();
