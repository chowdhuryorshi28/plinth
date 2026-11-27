-- ============================================================
-- PATCH: payments table grants + RLS + submit_deal_payment RPC
-- Run this in Supabase SQL Editor -> paste -> Run
-- Fixes: "permission denied for table payments" and null user_id
-- ============================================================

-- 1. Grant table-level access on payments
GRANT ALL ON TABLE payments TO authenticated, service_role;

-- 2. Enable RLS on payments
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

-- 3. Policies for payments (users can view & insert their own / their deal payments; admins can view & update all)
DROP POLICY IF EXISTS "payments_select_own_or_deal" ON payments;
CREATE POLICY "payments_select_own_or_deal" ON payments
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM deals
      WHERE deals.id = payments.deal_id
        AND (deals.owner_id = auth.uid() OR deals.helper_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = auth.uid()
        AND lower(email) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    )
  );

DROP POLICY IF EXISTS "payments_insert_own" ON payments;
CREATE POLICY "payments_insert_own" ON payments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM deals
      WHERE deals.id = payments.deal_id
        AND deals.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "payments_admin_update" ON payments;
CREATE POLICY "payments_admin_update" ON payments
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = auth.uid()
        AND lower(email) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = auth.uid()
        AND lower(email) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    )
  );

-- 4. Recreate submit_deal_payment RPC cleanly (SECURITY DEFINER, sets user_id)
DROP FUNCTION IF EXISTS submit_deal_payment(uuid, text, text);
DROP FUNCTION IF EXISTS submit_deal_payment(uuid, text);
CREATE OR REPLACE FUNCTION submit_deal_payment(
  p_deal_id uuid,
  p_trx_id text,
  p_sender text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal record;
  v_payment record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_deal FROM deals WHERE id = p_deal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal not found';
  END IF;

  IF auth.uid() != v_deal.owner_id AND auth.uid() != v_deal.helper_id THEN
    RAISE EXCEPTION 'Unauthorized: only participants can submit payment for this deal';
  END IF;

  IF v_deal.status = 'cancelled' THEN
    RAISE EXCEPTION 'This deal has been cancelled';
  END IF;

  IF v_deal.payment_status = 'paid' OR v_deal.status = 'completed' THEN
    RAISE EXCEPTION 'This deal has already been paid and completed';
  END IF;

  -- Record payment (explicitly setting user_id and purpose to satisfy NOT NULL)
  BEGIN
    INSERT INTO payments (deal_id, user_id, purpose, payer_id, payee_id, amount, trx_id, sender_number, status)
    VALUES (
      p_deal_id,
      v_deal.owner_id,
      'deal',
      v_deal.owner_id,
      v_deal.helper_id,
      v_deal.amount,
      trim(p_trx_id),
      trim(p_sender),
      'pending'
    )
    RETURNING * INTO v_payment;
  EXCEPTION WHEN undefined_column THEN
    INSERT INTO payments (deal_id, user_id, purpose, amount, trx_id, sender_number, status)
    VALUES (
      p_deal_id,
      v_deal.owner_id,
      'deal',
      v_deal.amount,
      trim(p_trx_id),
      trim(p_sender),
      'pending'
    )
    RETURNING * INTO v_payment;
  END;

  UPDATE deals
  SET payment_status = 'pending',
      status = 'awaiting_payment'
  WHERE id = p_deal_id;

  RETURN to_jsonb(v_payment);
END;
$$;

GRANT EXECUTE ON FUNCTION submit_deal_payment(uuid, text, text) TO authenticated;
