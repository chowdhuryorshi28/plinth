-- ============================================================
-- Platform Fee = 7%, with First Deal Free (0%) Offer for Everyone
-- Run this in Supabase SQL Editor -> paste -> Run
-- ============================================================

-- 1. Store standard fee rate in platform_settings
INSERT INTO public.platform_settings (key, value)
VALUES ('platform_fee_pct', '7')
ON CONFLICT (key) DO UPDATE SET value = '7';

-- 2. BEFORE INSERT trigger on public.deals (named zz_ so it runs last and overrides any legacy 10% trigger)
CREATE OR REPLACE FUNCTION public.zz_apply_plinth_fee_offer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prior_deals integer := 0;
BEGIN
  IF NEW.amount IS NULL THEN
    RETURN NEW;
  END IF;

  -- Check if the expert/helper already has any prior non-cancelled deal
  IF NEW.helper_id IS NOT NULL THEN
    SELECT count(*)
    INTO v_prior_deals
    FROM public.deals
    WHERE helper_id = NEW.helper_id
      AND id != NEW.id
      AND coalesce(status, '') != 'cancelled';
  END IF;

  IF v_prior_deals = 0 THEN
    -- First deal is FREE (0% platform fee offer)
    NEW.fee := 0;
    NEW.payout := NEW.amount;
  ELSE
    -- Standard 7% platform fee after first project
    NEW.fee := round(NEW.amount * 0.07);
    NEW.payout := NEW.amount - NEW.fee;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS zz_trg_apply_plinth_fee_offer ON public.deals;
CREATE TRIGGER zz_trg_apply_plinth_fee_offer
  BEFORE INSERT ON public.deals
  FOR EACH ROW
  EXECUTE FUNCTION public.zz_apply_plinth_fee_offer();
