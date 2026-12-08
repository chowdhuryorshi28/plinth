-- ============================================================
-- 1. Reset all users' existing wallet/earnings balances to ৳0
-- 2. Set withdrawal hold period to 2 days instead of 5 days
-- Run this in Supabase SQL Editor -> paste -> Run
-- ============================================================

-- 1. Reset every user's wallet/earnings balance to ৳0
DELETE FROM public.wallet_entries;

-- Close any stale pending withdrawal requests left over from before the reset
UPDATE public.withdrawals
SET status = 'rejected',
    admin_note = 'Cleared during site-wide balance reset'
WHERE status IN ('pending', 'requested');

-- 2. Set platform_settings payout_hold_days = 2 (instead of 5)
INSERT INTO public.platform_settings (key, value)
VALUES ('payout_hold_days', '2')
ON CONFLICT (key) DO UPDATE SET value = '2';

-- 3. Ensure any newly credited project earning uses a 2-day hold (even if an older trigger sets 5 days)
CREATE OR REPLACE FUNCTION public.enforce_2day_payout_hold()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.kind = 'earning' AND NEW.available_at IS NOT NULL AND NEW.available_at > (now() + interval '2 days') THEN
    NEW.available_at := now() + interval '2 days';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_2day_payout_hold ON public.wallet_entries;
CREATE TRIGGER trg_enforce_2day_payout_hold
  BEFORE INSERT ON public.wallet_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_2day_payout_hold();
