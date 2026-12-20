-- Prevent modification or deletion of existing audit records.
CREATE FUNCTION public.protect_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit records cannot be modified or deleted'
    USING ERRCODE = 'restrict_violation',
          CONSTRAINT = 'audit_logs_immutable';
END;
$$;
--> statement-breakpoint

CREATE TRIGGER protect_audit_logs
BEFORE UPDATE OR DELETE ON public.audit_logs
FOR EACH STATEMENT
EXECUTE FUNCTION public.protect_audit_logs();
