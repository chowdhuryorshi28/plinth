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

-- 5. Allow admins to update deals directly as well
DROP POLICY IF EXISTS "deals_admin_update" ON deals;
CREATE POLICY "deals_admin_update" ON deals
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

-- 6. admin_review_payment RPC (SECURITY DEFINER: approves/rejects payment and updates deals + projects + notifications)
DROP FUNCTION IF EXISTS admin_review_payment(uuid, boolean, text);
CREATE OR REPLACE FUNCTION admin_review_payment(
  p_payment_id uuid,
  p_approve boolean,
  p_note text DEFAULT ''
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_pay record;
  v_deal record;
  v_thread_id uuid := NULL;
  v_is_admin boolean;
  v_has_reviewed_at boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = auth.uid()
      AND lower(email) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
  ) OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND agent_code ILIKE 'AG-ADMIN%'
  ) INTO v_is_admin;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  SELECT * INTO v_pay FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'reviewed_at'
  ) INTO v_has_reviewed_at;

  IF p_approve THEN
    IF v_has_reviewed_at THEN
      UPDATE public.payments
      SET status = 'approved', admin_note = nullif(trim(p_note), ''), reviewed_at = now()
      WHERE id = p_payment_id;
    ELSE
      UPDATE public.payments
      SET status = 'approved', admin_note = nullif(trim(p_note), '')
      WHERE id = p_payment_id;
    END IF;

    IF v_pay.deal_id IS NOT NULL THEN
      SELECT * INTO v_deal FROM public.deals WHERE id = v_pay.deal_id;
      IF FOUND AND v_deal.status = 'awaiting_payment' THEN
        UPDATE public.deals
        SET status = 'accepted',
            payment_status = 'paid',
            paid_at = now()
        WHERE id = v_deal.id;

        IF v_deal.project_id IS NOT NULL THEN
          UPDATE public.projects SET status = 'in_progress' WHERE id = v_deal.project_id;
        END IF;

        INSERT INTO public.notifications (user_id, message, link)
        VALUES
          (v_deal.owner_id, '✅ Your bKash payment has been confirmed! The project is now in progress.', CASE WHEN v_deal.thread_id IS NOT NULL THEN '/messages/' || v_deal.thread_id::text ELSE '/messages' END),
          (v_deal.helper_id, '✅ Client payment has been confirmed! You can start working on the project now.', CASE WHEN v_deal.thread_id IS NOT NULL THEN '/messages/' || v_deal.thread_id::text ELSE '/messages' END);

        IF v_deal.thread_id IS NOT NULL THEN
          INSERT INTO public.messages (thread_id, sender_id, project_id, content)
          VALUES (v_deal.thread_id, v_deal.owner_id, v_deal.project_id, '✅ Payment confirmed by platform! Work can now begin.');
        END IF;
      ELSIF to_regclass('public.wallet_entries') IS NOT NULL THEN
        INSERT INTO public.wallet_entries (user_id, kind, amount, note, available_at)
        VALUES (v_pay.user_id, 'topup', v_pay.amount, 'Approved payment credited to wallet', now());
      END IF;
    ELSIF to_regclass('public.wallet_entries') IS NOT NULL THEN
      INSERT INTO public.wallet_entries (user_id, kind, amount, note, available_at)
      VALUES (v_pay.user_id, 'topup', v_pay.amount, 'Wallet top-up approved', now());
    END IF;
  ELSE
    IF v_has_reviewed_at THEN
      UPDATE public.payments
      SET status = 'rejected', admin_note = trim(p_note), reviewed_at = now()
      WHERE id = p_payment_id;
    ELSE
      UPDATE public.payments
      SET status = 'rejected', admin_note = trim(p_note)
      WHERE id = p_payment_id;
    END IF;

    IF v_pay.deal_id IS NOT NULL THEN
      SELECT * INTO v_deal FROM public.deals WHERE id = v_pay.deal_id;
      IF FOUND THEN
        v_thread_id := v_deal.thread_id;
        IF v_deal.status = 'awaiting_payment' THEN
          UPDATE public.deals
          SET payment_status = 'rejected',
              status = 'awaiting_payment'
          WHERE id = v_deal.id;

          IF v_deal.project_id IS NOT NULL THEN
            UPDATE public.projects SET status = 'open' WHERE id = v_deal.project_id;
          END IF;
        END IF;
      END IF;
    END IF;

    INSERT INTO public.notifications (user_id, message, link)
    VALUES (
      v_pay.user_id,
      'Your bKash payment could not be confirmed: ' || coalesce(nullif(trim(p_note), ''), 'Please check TrxID and try again.'),
      CASE WHEN v_thread_id IS NOT NULL THEN '/messages/' || v_thread_id::text ELSE '/messages' END
    );
  END IF;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_review_payment(uuid, boolean, text) TO authenticated;

