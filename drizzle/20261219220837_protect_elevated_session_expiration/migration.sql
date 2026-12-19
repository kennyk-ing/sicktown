CREATE FUNCTION protect_elevated_session_expiration()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Better Auth normally extends active sessions automatically.
  -- Elevated sessions may expire sooner, but never later.
  IF OLD.league_admin_elevated AND NEW.expires_at > OLD.expires_at THEN
    NEW.expires_at := OLD.expires_at;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER protect_elevated_session_expiration
BEFORE UPDATE OF expires_at ON "session"
FOR EACH ROW
EXECUTE FUNCTION protect_elevated_session_expiration();
