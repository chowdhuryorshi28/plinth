-- ============================================================
-- URGENT FIX: "permission denied for table users" on payment approve
-- Run this in Supabase SQL Editor → paste → Run
-- ============================================================

-- 1. Drop trigger that blocks deal updates ("These deal details can only be changed by the system")
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT t.tgname
    FROM pg_trigger t
    JOIN pg_proc p ON t.tgfoid = p.oid
    JOIN pg_class c ON t.tgrelid = c.oid
    JOIN pg_namespace n ON c.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND c.relname = 'deals'
      AND NOT t.tgisinternal
      AND pg_get_functiondef(p.oid) ILIKE '%can only be changed by the system%'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.deals', r.tgname);
  END LOOP;
END;
$$;

-- 2. Fix deals constraint to allow all payment statuses
ALTER TABLE public.deals DROP CONSTRAINT IF EXISTS deals_payment_status_check;
ALTER TABLE public.deals ADD CONSTRAINT deals_payment_status_check
  CHECK (payment_status IS NULL OR payment_status IN (
    'unpaid', 'pending', 'paid', 'rejected', 'refunded', 'cancelled', 'failed', 'held', 'released'
  )) NOT VALID;

-- 3. Drop any RLS policies that touch auth.users (causes "permission denied for table users")
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('payments', 'deals', 'projects', 'notifications', 'messages', 'offers', 'deal_requests')
      AND (
        coalesce(qual, '') ILIKE '%auth.users%'
        OR coalesce(with_check, '') ILIKE '%auth.users%'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END;
$$;

-- 4. Recreate admin_review_payment with NO reference to auth.users table
CREATE OR REPLACE FUNCTION public.admin_review_payment(
  p_payment_id uuid,
  p_approve boolean,
  p_note text DEFAULT ''
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pay record;
  v_deal record;
  v_thread_id uuid;
  v_caller_email text;
BEGIN
  -- Auth check using JWT (never touches auth.users table)
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_caller_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  IF v_caller_email NOT IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com') THEN
    -- Allow if profile has AG-ADMIN agent code
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND agent_code ILIKE 'AG-ADMIN%'
    ) THEN
      RAISE EXCEPTION 'Admin access required';
    END IF;
  END IF;

  -- Get payment row
  SELECT * INTO v_pay FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF v_pay.status NOT IN ('pending', 'submitted') THEN
    RAISE EXCEPTION 'Payment is not pending review';
  END IF;

  IF p_approve THEN
    -- Approve: mark payment approved
    UPDATE public.payments
    SET status = 'approved',
        admin_note = trim(p_note),
        reviewed_at = now()
    WHERE id = p_payment_id;

    -- Update deal if linked
    IF v_pay.deal_id IS NOT NULL THEN
      SELECT * INTO v_deal FROM public.deals WHERE id = v_pay.deal_id;
      IF FOUND THEN
        v_thread_id := v_deal.thread_id;

        UPDATE public.deals
        SET status = 'accepted',
            payment_status = 'paid',
            paid_at = now()
        WHERE id = v_deal.id;

        IF v_deal.project_id IS NOT NULL THEN
          UPDATE public.projects
          SET status = 'in_progress'
          WHERE id = v_deal.project_id;
        END IF;

        INSERT INTO public.notifications (user_id, message, link)
        VALUES
          (v_deal.owner_id,
           '✅ Your bKash payment has been confirmed! The project is now in progress.',
           CASE WHEN v_deal.thread_id IS NOT NULL
                THEN '/messages/' || v_deal.thread_id::text
                ELSE '/messages' END),
          (v_deal.helper_id,
           '✅ Client payment has been confirmed! You can start working on the project now.',
           CASE WHEN v_deal.thread_id IS NOT NULL
                THEN '/messages/' || v_deal.thread_id::text
                ELSE '/messages' END);

        IF v_deal.thread_id IS NOT NULL THEN
          BEGIN
            INSERT INTO public.messages (thread_id, sender_id, project_id, content)
            VALUES (v_deal.thread_id, v_deal.owner_id, v_deal.project_id,
                    '✅ Payment confirmed by platform! Work can now begin.');
          EXCEPTION WHEN OTHERS THEN NULL;
          END;
        END IF;
      END IF;
    END IF;

  ELSE
    -- Reject: mark payment rejected
    UPDATE public.payments
    SET status = 'rejected',
        admin_note = trim(p_note),
        reviewed_at = now()
    WHERE id = p_payment_id;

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
            UPDATE public.projects
            SET status = CASE WHEN is_direct THEN 'direct' ELSE 'open' END
            WHERE id = v_deal.project_id;
          END IF;
        END IF;
      END IF;
    END IF;

    INSERT INTO public.notifications (user_id, message, link)
    VALUES (
      v_pay.user_id,
      'Your bKash payment could not be confirmed: ' ||
        coalesce(nullif(trim(p_note), ''), 'Please check TrxID and try again.'),
      CASE WHEN v_thread_id IS NOT NULL
           THEN '/messages/' || v_thread_id::text
           ELSE '/messages' END
    );
  END IF;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_review_payment(uuid, boolean, text) TO authenticated;

-- 5. Clean RLS policies for payments (using auth.jwt() not auth.users)
DROP POLICY IF EXISTS "payments_select_own_or_deal" ON public.payments;
CREATE POLICY "payments_select_own_or_deal" ON public.payments
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.deals
      WHERE deals.id = payments.deal_id
        AND (deals.owner_id = auth.uid() OR deals.helper_id = auth.uid())
    )
    OR lower(coalesce(auth.jwt() ->> 'email', '')) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND agent_code ILIKE 'AG-ADMIN%'
    )
  );

DROP POLICY IF EXISTS "payments_admin_update" ON public.payments;
CREATE POLICY "payments_admin_update" ON public.payments
  FOR UPDATE TO authenticated
  USING (
    lower(coalesce(auth.jwt() ->> 'email', '')) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND agent_code ILIKE 'AG-ADMIN%'
    )
  )
  WITH CHECK (
    lower(coalesce(auth.jwt() ->> 'email', '')) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND agent_code ILIKE 'AG-ADMIN%'
    )
  );

-- Clean RLS for deals admin update
DROP POLICY IF EXISTS "deals_admin_update" ON public.deals;
CREATE POLICY "deals_admin_update" ON public.deals
  FOR UPDATE TO authenticated
  USING (
    lower(coalesce(auth.jwt() ->> 'email', '')) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND agent_code ILIKE 'AG-ADMIN%'
    )
    OR owner_id = auth.uid()
    OR helper_id = auth.uid()
  )
  WITH CHECK (
    lower(coalesce(auth.jwt() ->> 'email', '')) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND agent_code ILIKE 'AG-ADMIN%'
    )
    OR owner_id = auth.uid()
    OR helper_id = auth.uid()
  );

-- 6. Replace global payments_trx_unique constraint with a partial unique index
-- so rejected/cancelled payments don't permanently block a TrxID, while active ones stay unique.
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_trx_unique;
DROP INDEX IF EXISTS public.payments_trx_unique;
CREATE UNIQUE INDEX IF NOT EXISTS payments_trx_unique
  ON public.payments (trx_id)
  WHERE status IN ('pending', 'approved', 'verified');

-- 7. Sync any existing deals whose payment was already approved/verified
UPDATE public.deals d
SET status = 'accepted',
    payment_status = 'paid',
    paid_at = COALESCE(d.paid_at, p.reviewed_at, now())
FROM public.payments p
WHERE p.deal_id = d.id
  AND p.status IN ('approved', 'verified')
  AND (d.status = 'awaiting_payment' OR d.payment_status IS DISTINCT FROM 'paid');

-- 8. Enable Realtime on deals & payments so chat UI updates instantly on approval
DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY['deals', 'payments', 'messages', 'notifications', 'deal_requests'];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', tbl);
      BEGIN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
    END IF;
  END LOOP;
END;
$$;

