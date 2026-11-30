-- ============================================================
-- COMPLETE FIX: Admin Payment Approval + Admin Notifications + Site-Wide Realtime
-- Run this in Supabase SQL Editor -> paste -> Run
-- ============================================================

-- 0. Drop any legacy trigger on deals that blocks system/admin status updates ("These deal details can only be changed by the system")
DO $$
DECLARE
  r record;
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
      AND pg_get_functiondef(p.oid) ILIKE '%These deal details can only be changed by the system%'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.deals', r.tgname);
  END LOOP;
END;
$$;

-- 1. Ensure required columns & constraints exist (prevents "column does not exist" & check constraint crashes)
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS paid_at timestamptz;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS admin_note text;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS is_direct boolean NOT NULL DEFAULT false;

-- Backfill existing in-chat projects so they never leak into the main feed
UPDATE public.projects
SET is_direct = true,
    status = CASE WHEN status = 'open' THEN 'direct' ELSE status END
WHERE status = 'direct'
   OR id IN (
     SELECT DISTINCT project_id FROM public.messages
     WHERE content IS NULL AND project_id IS NOT NULL
   );

ALTER TABLE public.deals DROP CONSTRAINT IF EXISTS deals_payment_status_check;
ALTER TABLE public.deals ADD CONSTRAINT deals_payment_status_check
  CHECK (payment_status IS NULL OR payment_status IN ('unpaid', 'pending', 'paid', 'rejected', 'refunded', 'cancelled', 'failed', 'held', 'released')) NOT VALID;

-- 1b. Drop ANY existing RLS policies on payment/deal tables that reference auth.users (prevents "permission denied for table users")
DO $$
DECLARE
  r record;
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

-- 1c. Recreate clean RLS policies on payments & deals using auth.jwt() (NEVER auth.users)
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

DROP POLICY IF EXISTS "deals_admin_update" ON public.deals;
CREATE POLICY "deals_admin_update" ON public.deals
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

-- 2. Notify platform admins RPC (SECURITY DEFINER so any user can notify admins)
DROP FUNCTION IF EXISTS notify_platform_admins(text, text);
CREATE OR REPLACE FUNCTION notify_platform_admins(p_message text, p_link text DEFAULT '/admin')
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_admin_id uuid;
BEGIN
  FOR v_admin_id IN
    SELECT DISTINCT id FROM (
      SELECT id FROM auth.users
      WHERE lower(email) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
      UNION
      SELECT id FROM public.profiles
      WHERE agent_code ILIKE 'AG-ADMIN%'
         OR display_name ILIKE '%admin%'
    ) admins
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.notifications
      WHERE user_id = v_admin_id
        AND message = p_message
        AND created_at > now() - interval '15 seconds'
    ) THEN
      INSERT INTO public.notifications (user_id, message, link)
      VALUES (v_admin_id, p_message, coalesce(nullif(trim(p_link), ''), '/admin/payments'));
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION notify_platform_admins(text, text) TO authenticated, anon;

-- 3. submit_deal_payment RPC: records payment, updates deal, AND notifies admins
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
SET search_path = public, auth
AS $$
DECLARE
  v_deal record;
  v_payment record;
  v_proj_title text := 'project';
  v_notif_msg text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id;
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

  BEGIN
    INSERT INTO public.payments (deal_id, user_id, purpose, payer_id, payee_id, amount, trx_id, sender_number, status)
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
    INSERT INTO public.payments (deal_id, user_id, purpose, amount, trx_id, sender_number, status)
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

  UPDATE public.deals
  SET payment_status = 'pending',
      status = 'awaiting_payment'
  WHERE id = p_deal_id;

  IF v_deal.project_id IS NOT NULL THEN
    SELECT coalesce(title, 'project') INTO v_proj_title
    FROM public.projects WHERE id = v_deal.project_id;
  END IF;

  v_notif_msg := '💳 bKash payment submitted for "' || v_proj_title || '" (TrxID: ' || trim(p_trx_id) || ', ৳' || v_deal.amount::text || '). Please review in admin panel.';
  PERFORM public.notify_platform_admins(v_notif_msg, '/admin/payments');

  RETURN to_jsonb(v_payment);
END;
$$;

GRANT EXECUTE ON FUNCTION submit_deal_payment(uuid, text, text) TO authenticated;

-- 4. admin_review_payment RPC: safely approves/rejects payment & transitions deal + project + notifications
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
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_is_admin :=
    lower(coalesce(auth.jwt() ->> 'email', '')) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND (agent_code ILIKE 'AG-ADMIN%' OR display_name ILIKE '%admin%')
    );

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  SELECT * INTO v_pay FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  IF p_approve THEN
    UPDATE public.payments
    SET status = 'approved',
        admin_note = nullif(trim(p_note), ''),
        reviewed_at = now()
    WHERE id = p_payment_id;

    IF v_pay.deal_id IS NOT NULL THEN
      SELECT * INTO v_deal FROM public.deals WHERE id = v_pay.deal_id;
      IF FOUND AND v_deal.status NOT IN ('cancelled', 'completed') AND v_deal.payment_status IS DISTINCT FROM 'paid' THEN
        UPDATE public.deals
        SET status = 'accepted',
            payment_status = 'paid',
            paid_at = COALESCE(paid_at, now())
        WHERE id = v_deal.id;

        IF v_deal.project_id IS NOT NULL THEN
          UPDATE public.projects SET status = 'in_progress' WHERE id = v_deal.project_id;
        END IF;

        INSERT INTO public.notifications (user_id, message, link)
        VALUES
          (v_deal.owner_id, '✅ Your bKash payment has been confirmed! The project is now in progress.', CASE WHEN v_deal.thread_id IS NOT NULL THEN '/messages/' || v_deal.thread_id::text ELSE '/messages' END),
          (v_deal.helper_id, '✅ Client payment has been confirmed! You can start working on the project now.', CASE WHEN v_deal.thread_id IS NOT NULL THEN '/messages/' || v_deal.thread_id::text ELSE '/messages' END);

        IF v_deal.thread_id IS NOT NULL THEN
          BEGIN
            INSERT INTO public.messages (thread_id, sender_id, project_id, content)
            VALUES (v_deal.thread_id, v_deal.owner_id, v_deal.project_id, '✅ Payment confirmed by platform! Work can now begin.');
          EXCEPTION WHEN OTHERS THEN NULL;
          END;
        END IF;
      ELSIF to_regclass('public.wallet_entries') IS NOT NULL AND NOT FOUND THEN
        INSERT INTO public.wallet_entries (user_id, kind, amount, note, available_at)
        VALUES (v_pay.user_id, 'topup', v_pay.amount, 'Approved payment credited to wallet', now());
      END IF;
    ELSIF to_regclass('public.wallet_entries') IS NOT NULL THEN
      INSERT INTO public.wallet_entries (user_id, kind, amount, note, available_at)
      VALUES (v_pay.user_id, 'topup', v_pay.amount, 'Wallet top-up approved', now());
    END IF;
  ELSE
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
      'Your bKash payment could not be confirmed: ' || coalesce(nullif(trim(p_note), ''), 'Please check TrxID and try again.'),
      CASE WHEN v_thread_id IS NOT NULL THEN '/messages/' || v_thread_id::text ELSE '/messages' END
    );
  END IF;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_review_payment(uuid, boolean, text) TO authenticated;

-- 5. Keep in-chat projects out of main feed in accept_chat_deal, cancel_unpaid_deal, respond_deal_cancel
CREATE OR REPLACE FUNCTION public.cancel_unpaid_deal(p_deal_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF auth.uid() != v_deal.owner_id AND auth.uid() != v_deal.helper_id THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  UPDATE public.deals SET status = 'cancelled', payment_status = 'cancelled'
  WHERE id = p_deal_id AND payment_status != 'paid';

  IF v_deal.project_id IS NOT NULL THEN
    UPDATE public.projects SET status = CASE WHEN is_direct THEN 'direct' ELSE 'open' END WHERE id = v_deal.project_id;
    UPDATE public.offers SET status = 'declined' WHERE project_id = v_deal.project_id AND agent_id = v_deal.helper_id;
    UPDATE public.offers SET status = 'pending' WHERE project_id = v_deal.project_id AND agent_id != v_deal.helper_id;
  END IF;
  RETURN true;
END;
$$;
GRANT EXECUTE ON FUNCTION public.cancel_unpaid_deal(uuid) TO authenticated;

-- 6. Equal showcase vote weight (1 vote = 1 vote for everyone)
INSERT INTO public.platform_settings (key, value)
VALUES ('vote_jury_weight', '1')
ON CONFLICT (key) DO UPDATE SET value = '1';

UPDATE public.portfolio_votes SET weight = 1 WHERE weight IS DISTINCT FROM 1;

-- 7. Enable Supabase Realtime on all live tables (so notifications, messages, deals, payments, projects, gigs update without refresh)
DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'notifications',
    'messages',
    'threads',
    'deals',
    'payments',
    'projects',
    'offers',
    'deal_requests',
    'gigs',
    'wallet_entries'
  ];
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
