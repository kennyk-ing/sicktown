CREATE FUNCTION public.revoke_sessions_on_role_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM public.session
  WHERE user_id = NEW.id;

  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- PostgreSQL fires UPDATE OF triggers even when a column is
-- assigned its existing value. Only revoke sessions when the
-- user's role actually changes.
CREATE TRIGGER revoke_sessions_on_role_change
AFTER UPDATE OF role ON public."user"
FOR EACH ROW
WHEN (OLD.role IS DISTINCT FROM NEW.role)
EXECUTE FUNCTION public.revoke_sessions_on_role_change();
