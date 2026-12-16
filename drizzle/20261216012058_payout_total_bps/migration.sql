-- Calculate the total percentage allocated by a payout tier.
-- Payouts are expressed in basis points, where 10,000 = 100%.
CREATE FUNCTION public.payout_total_bps(shares integer[])
RETURNS bigint
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT COALESCE(SUM(bps), 0)
  FROM unnest(shares) AS payouts(bps);
$$;
