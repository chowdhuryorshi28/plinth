-- ============================================================
-- Complete Fix: Showcase Voting/Likes + PDF Support + Deal Acceptance + Payments
-- Run this in your Supabase SQL Editor: Paste and click Run
-- ============================================================

-- ── 1. PORTFOLIO ITEMS COLUMNS (PDF & File Type Support) ─────

ALTER TABLE portfolio_items ADD COLUMN IF NOT EXISTS pdf_path text;
ALTER TABLE portfolio_items ADD COLUMN IF NOT EXISTS file_type text DEFAULT 'image';

GRANT ALL ON TABLE portfolio_items TO authenticated;
GRANT SELECT ON TABLE portfolio_items TO anon;

-- ── 2. SHOWCASE SETTINGS & VOTES TABLE ────────────────────────

CREATE TABLE IF NOT EXISTS platform_settings (
  key text PRIMARY KEY,
  value text NOT NULL
);

ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ps_public_read" ON platform_settings;
CREATE POLICY "ps_public_read" ON platform_settings
  FOR SELECT USING (true);

GRANT ALL ON TABLE platform_settings TO authenticated, service_role;
GRANT SELECT ON TABLE platform_settings TO anon;

-- Relax min account age to 0 so all accounts can vote immediately
INSERT INTO platform_settings (key, value)
VALUES 
  ('vote_min_account_days', '0'),
  ('vote_daily_limit', '50'),
  ('vote_jury_weight', '5')
ON CONFLICT (key) DO UPDATE
SET value = EXCLUDED.value;

-- Ensure portfolio_votes table exists
CREATE TABLE IF NOT EXISTS portfolio_votes (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id     uuid        NOT NULL REFERENCES portfolio_items(id) ON DELETE CASCADE,
  voter_id    uuid        NOT NULL REFERENCES profiles(id)        ON DELETE CASCADE,
  weight      int         NOT NULL DEFAULT 1,
  cast_at     timestamptz NOT NULL DEFAULT now(),
  month_key   text        NOT NULL,
  voided      boolean     NOT NULL DEFAULT false,
  void_reason text,
  void_by     uuid        REFERENCES profiles(id),
  void_at     timestamptz,
  UNIQUE (item_id, voter_id, month_key)
);

-- Enable RLS
ALTER TABLE portfolio_votes ENABLE ROW LEVEL SECURITY;

-- ── CRITICAL: Explicit table permission grants ──────────────
-- This prevents "permission denied for table portfolio_votes"
GRANT ALL ON TABLE portfolio_votes TO authenticated;
GRANT ALL ON TABLE portfolio_votes TO service_role;
GRANT SELECT ON TABLE portfolio_votes TO anon;

-- Allow reading votes
DROP POLICY IF EXISTS "pv_authenticated_select" ON portfolio_votes;
CREATE POLICY "pv_authenticated_select" ON portfolio_votes
  FOR SELECT TO authenticated USING (true);

-- Allow direct insert & delete for voter's own row (resilient fallback)
DROP POLICY IF EXISTS "pv_no_direct_insert" ON portfolio_votes;
DROP POLICY IF EXISTS "pv_authenticated_insert" ON portfolio_votes;
CREATE POLICY "pv_authenticated_insert" ON portfolio_votes
  FOR INSERT TO authenticated WITH CHECK (voter_id = auth.uid());

DROP POLICY IF EXISTS "pv_no_direct_delete" ON portfolio_votes;
DROP POLICY IF EXISTS "pv_authenticated_delete" ON portfolio_votes;
CREATE POLICY "pv_authenticated_delete" ON portfolio_votes
  FOR DELETE TO authenticated USING (voter_id = auth.uid());

-- ── 3. CAST_VOTE & REMOVE_VOTE RPCs ──────────────────────────

DROP FUNCTION IF EXISTS cast_vote(uuid);
CREATE OR REPLACE FUNCTION cast_vote(p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_voter_id          uuid := auth.uid();
  v_min_days          int;
  v_daily_limit       int;
  v_jury_weight       int;
  v_voter             profiles%ROWTYPE;
  v_item              portfolio_items%ROWTYPE;
  v_month_key         text := to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM');
  v_weight            int := 1;
  v_is_admin          boolean := false;
BEGIN
  -- 1. Must be authenticated
  IF v_voter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  END IF;

  -- Check admin email
  v_is_admin := coalesce(auth.jwt() ->> 'email' IN ('2109026.doa.ruet@gmail.com', 'screwedone7@gmail.com'), false);

  -- Load settings
  SELECT value::int INTO v_min_days   FROM platform_settings WHERE key = 'vote_min_account_days';
  SELECT value::int INTO v_daily_limit FROM platform_settings WHERE key = 'vote_daily_limit';
  SELECT value::int INTO v_jury_weight FROM platform_settings WHERE key = 'vote_jury_weight';
  v_min_days    := COALESCE(v_min_days, 0);
  v_daily_limit := COALESCE(v_daily_limit, 50);
  v_jury_weight := COALESCE(v_jury_weight, 5);

  -- 2. Load voter profile
  SELECT * INTO v_voter FROM profiles WHERE id = v_voter_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'profile_not_found');
  END IF;

  -- Check admin in profile
  IF v_voter.account_type = 'admin' OR v_voter.agent_code ILIKE 'AG-ADMIN%' THEN
    v_is_admin := true;
  END IF;

  -- 3. Email verified & account age (admins bypass)
  IF NOT v_is_admin THEN
    IF NOT COALESCE(v_voter.email_verified, true) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'email_not_verified');
    END IF;

    IF v_min_days > 0 AND v_voter.created_at > now() - (v_min_days || ' days')::interval THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'account_too_new', 'min_days', v_min_days);
    END IF;
  END IF;

  -- 4. Voter not suspended
  IF v_voter.suspended_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'voter_suspended');
  END IF;

  -- 5. Load item
  SELECT * INTO v_item FROM portfolio_items WHERE id = p_item_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'item_not_found');
  END IF;

  -- 6. Own piece check
  IF v_item.profile_id = v_voter_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'own_piece');
  END IF;

  -- 7. Weight
  IF v_voter.verification_status = 'verified' OR v_is_admin THEN
    v_weight := v_jury_weight;
  ELSE
    v_weight := 1;
  END IF;

  -- 8. Upsert vote for this month
  INSERT INTO portfolio_votes (item_id, voter_id, weight, cast_at, month_key, voided)
  VALUES (p_item_id, v_voter_id, v_weight, now(), v_month_key, false)
  ON CONFLICT (item_id, voter_id, month_key)
  DO UPDATE SET
    weight = EXCLUDED.weight,
    cast_at = now(),
    voided = false,
    void_reason = NULL;

  RETURN jsonb_build_object('ok', true, 'weight', v_weight);
END;
$$;

GRANT EXECUTE ON FUNCTION cast_vote(uuid) TO authenticated, anon;

DROP FUNCTION IF EXISTS remove_vote(uuid);
CREATE OR REPLACE FUNCTION remove_vote(p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_voter_id uuid := auth.uid();
  v_month_key text := to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM');
BEGIN
  IF v_voter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  END IF;

  DELETE FROM portfolio_votes
  WHERE item_id = p_item_id
    AND voter_id = v_voter_id
    AND month_key = v_month_key;

  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION remove_vote(uuid) TO authenticated, anon;

DROP FUNCTION IF EXISTS get_my_vote_status(uuid[]);
CREATE OR REPLACE FUNCTION get_my_vote_status(p_item_ids uuid[])
RETURNS TABLE(item_id uuid, voted boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    i.id AS item_id,
    EXISTS (
      SELECT 1 FROM portfolio_votes pv
      WHERE pv.item_id = i.id
        AND pv.voter_id = auth.uid()
        AND pv.month_key = to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM')
        AND NOT COALESCE(pv.voided, false)
    ) AS voted
  FROM unnest(p_item_ids) AS i(id);
$$;

GRANT EXECUTE ON FUNCTION get_my_vote_status(uuid[]) TO authenticated, anon;

-- ── 4. FIX DEAL ACCEPTANCE ("permission denied for table users") ─

DROP FUNCTION IF EXISTS accept_chat_deal(uuid, uuid, uuid, uuid, integer);
CREATE OR REPLACE FUNCTION accept_chat_deal(
  p_thread_id uuid,
  p_project_id uuid,
  p_owner_id uuid,
  p_helper_id uuid,
  p_amount integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal record;
  v_has_payment_status boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF auth.uid() != p_owner_id AND auth.uid() != p_helper_id THEN
    RAISE EXCEPTION 'Unauthorized: you are not a participant in this deal';
  END IF;

  -- Block re-accepting an offer that was already cancelled between these two users for this project
  IF EXISTS (
    SELECT 1 FROM deals
    WHERE project_id = p_project_id
      AND thread_id = p_thread_id
      AND status = 'cancelled'
  ) THEN
    RAISE EXCEPTION 'This offer was cancelled and cannot be accepted again';
  END IF;

  -- 1. Ensure offer row exists and is marked accepted
  IF EXISTS (
    SELECT 1 FROM offers WHERE project_id = p_project_id AND agent_id = p_helper_id
  ) THEN
    UPDATE offers
    SET amount = p_amount, status = 'accepted'
    WHERE project_id = p_project_id AND agent_id = p_helper_id;
  ELSE
    INSERT INTO offers (project_id, agent_id, amount, delivery_days, status)
    VALUES (p_project_id, p_helper_id, p_amount, 7, 'accepted');
  END IF;

  -- 2. Check if payment_status column exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'deals'
      AND column_name = 'payment_status'
  ) INTO v_has_payment_status;

  -- 3. Clean up any stale unpaid deals for this project or thread (prevents deals_one_live_per_thread violation)
  DELETE FROM deals
  WHERE (project_id = p_project_id OR thread_id = p_thread_id)
    AND (payment_status = 'unpaid' OR payment_status IS NULL)
    AND status = 'awaiting_payment';

  -- If an active/paid deal still exists on this thread, fail cleanly
  IF EXISTS (
    SELECT 1 FROM deals
    WHERE thread_id = p_thread_id
      AND status NOT IN ('completed', 'cancelled')
  ) THEN
    RAISE EXCEPTION 'An active deal already exists in this conversation';
  END IF;

  -- 4. Insert the deal
  IF v_has_payment_status THEN
    INSERT INTO deals (thread_id, project_id, owner_id, helper_id, amount, status, payment_status)
    VALUES (p_thread_id, p_project_id, p_owner_id, p_helper_id, p_amount, 'awaiting_payment', 'unpaid')
    RETURNING * INTO v_deal;
  ELSE
    INSERT INTO deals (thread_id, project_id, owner_id, helper_id, amount, status)
    VALUES (p_thread_id, p_project_id, p_owner_id, p_helper_id, p_amount, 'awaiting_payment')
    RETURNING * INTO v_deal;
  END IF;

  -- 5. Update thread & project budget (keep direct status for in-chat projects, open for public projects)
  UPDATE threads SET project_id = p_project_id WHERE id = p_thread_id;
  UPDATE projects SET budget = p_amount, status = CASE WHEN is_direct OR status = 'direct' THEN 'direct' ELSE 'open' END WHERE id = p_project_id;

  RETURN to_jsonb(v_deal);
END;
$$;

GRANT EXECUTE ON FUNCTION accept_chat_deal(uuid, uuid, uuid, uuid, integer) TO authenticated;

-- ── 5. FIX "This project already has a paid deal" & SUBMIT PAYMENT ─

GRANT ALL ON TABLE payments TO authenticated, service_role;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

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

UPDATE projects
SET status = 'open'
WHERE id IN (
  SELECT project_id FROM deals WHERE payment_status = 'unpaid' OR status = 'awaiting_payment'
);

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

  -- Only block if payment is already confirmed/completed
  IF v_deal.payment_status = 'paid' OR v_deal.status = 'completed' THEN
    RAISE EXCEPTION 'This deal has already been paid and completed';
  END IF;

  -- Record payment (including user_id and purpose to satisfy NOT NULL constraints)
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

  -- Update deal to pending review
  UPDATE deals
  SET payment_status = 'pending',
      status = 'awaiting_payment'
  WHERE id = p_deal_id;

  RETURN to_jsonb(v_payment);
EXCEPTION WHEN OTHERS THEN
  BEGIN
    INSERT INTO payments (deal_id, user_id, purpose, amount, trx_id, sender_number, status)
    VALUES (p_deal_id, v_deal.owner_id, 'deal', v_deal.amount, trim(p_trx_id), trim(p_sender), 'pending')
    RETURNING * INTO v_payment;

    UPDATE deals SET payment_status = 'pending' WHERE id = p_deal_id;
    RETURN to_jsonb(v_payment);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION '%', SQLERRM;
  END;
END;
$$;

GRANT EXECUTE ON FUNCTION submit_deal_payment(uuid, text, text) TO authenticated;

DROP FUNCTION IF EXISTS cancel_unpaid_deal(uuid);
CREATE OR REPLACE FUNCTION cancel_unpaid_deal(p_deal_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_deal FROM deals WHERE id = p_deal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal not found';
  END IF;

  IF auth.uid() != v_deal.owner_id AND auth.uid() != v_deal.helper_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE deals
  SET status = 'cancelled', payment_status = 'cancelled'
  WHERE id = p_deal_id AND payment_status != 'paid';

  -- Reopen project so other agents can be accepted and work continues
  IF v_deal.project_id IS NOT NULL THEN
    UPDATE projects SET status = 'open' WHERE id = v_deal.project_id;
    -- Mark cancelled helper offer as declined
    UPDATE offers SET status = 'declined' WHERE project_id = v_deal.project_id AND agent_id = v_deal.helper_id;
    -- Reopen any other offers to pending
    UPDATE offers SET status = 'pending' WHERE project_id = v_deal.project_id AND agent_id != v_deal.helper_id;
  END IF;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION cancel_unpaid_deal(uuid) TO authenticated;

-- ── deal_requests table (created at top level, not inside RPC) ─
CREATE TABLE IF NOT EXISTS deal_requests (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id      uuid        NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  requested_by uuid        REFERENCES profiles(id),
  kind         text        NOT NULL,
  reason       text        NOT NULL DEFAULT '',
  status       text        NOT NULL DEFAULT 'pending',
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz
);

GRANT ALL ON TABLE deal_requests TO authenticated, service_role;
GRANT SELECT ON TABLE deal_requests TO anon;

ALTER TABLE deal_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deal_requests_all" ON deal_requests;
DROP POLICY IF EXISTS "deal_requests_participants" ON deal_requests;
CREATE POLICY "deal_requests_participants" ON deal_requests
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM deals
      WHERE deals.id = deal_requests.deal_id
        AND (deals.owner_id = auth.uid() OR deals.helper_id = auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM deals
      WHERE deals.id = deal_requests.deal_id
        AND (deals.owner_id = auth.uid() OR deals.helper_id = auth.uid())
    )
  );

-- Deal cancellation request RPC (no DDL inside — table created above)
DROP FUNCTION IF EXISTS request_deal_cancel(uuid, text);
CREATE OR REPLACE FUNCTION request_deal_cancel(p_deal_id uuid, p_reason text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_deal FROM deals WHERE id = p_deal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal not found';
  END IF;

  IF auth.uid() != v_deal.owner_id AND auth.uid() != v_deal.helper_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  -- Cancel any existing pending request first (idempotent)
  UPDATE deal_requests
  SET status = 'withdrawn', resolved_at = now()
  WHERE deal_id = p_deal_id AND status = 'pending';

  -- Insert the new cancellation request
  INSERT INTO deal_requests (deal_id, requested_by, kind, reason, status)
  VALUES (p_deal_id, auth.uid(), 'cancel', trim(p_reason), 'pending');

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION request_deal_cancel(uuid, text) TO authenticated;

-- Deal cancellation response RPC
CREATE OR REPLACE FUNCTION respond_deal_cancel(p_request_id uuid, p_accept boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req record;
  v_deal record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_req FROM deal_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;

  SELECT * INTO v_deal FROM deals WHERE id = v_req.deal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal not found';
  END IF;

  -- Must be the OTHER participant responding
  IF auth.uid() = v_req.requested_by THEN
    RAISE EXCEPTION 'Cannot respond to your own cancellation request';
  END IF;

  IF auth.uid() != v_deal.owner_id AND auth.uid() != v_deal.helper_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE deal_requests
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
      resolved_at = now()
  WHERE id = p_request_id;

  IF p_accept THEN
    IF v_deal.payment_status = 'paid' THEN
      UPDATE deals
      SET status = 'cancelled', payment_status = 'refunded'
      WHERE id = v_deal.id;

      -- Credit refund to client wallet if wallet_entries table exists
      IF to_regclass('public.wallet_entries') IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM wallet_entries WHERE deal_id = v_deal.id AND kind = 'refund'
        ) THEN
          INSERT INTO wallet_entries (user_id, deal_id, kind, amount, note, available_at)
          VALUES (v_deal.owner_id, v_deal.id, 'refund', v_deal.amount, 'Refund for cancelled deal', now());
        END IF;
      END IF;
    ELSE
      UPDATE deals
      SET status = 'cancelled', payment_status = 'cancelled'
      WHERE id = v_deal.id;
    END IF;

    -- Reopen project so other agents can propose and chat
    IF v_deal.project_id IS NOT NULL THEN
      UPDATE projects SET status = 'open' WHERE id = v_deal.project_id;
      UPDATE offers SET status = 'declined' WHERE project_id = v_deal.project_id AND agent_id = v_deal.helper_id;
      UPDATE offers SET status = 'pending' WHERE project_id = v_deal.project_id AND agent_id != v_deal.helper_id;
    END IF;
  END IF;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION respond_deal_cancel(uuid, boolean) TO authenticated;

-- Notify platform admins RPC
CREATE OR REPLACE FUNCTION notify_platform_admins(p_message text, p_link text DEFAULT '/admin')
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_admin_id uuid;
BEGIN
  -- 1. Notify admins by email in auth.users
  FOR v_admin_id IN
    SELECT id FROM auth.users WHERE lower(email) IN ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
  LOOP
    INSERT INTO public.notifications (user_id, message, link)
    VALUES (v_admin_id, p_message, p_link);
  END LOOP;

  -- 2. Notify admins by agent_code or display_name in profiles
  FOR v_admin_id IN
    SELECT id FROM public.profiles
    WHERE agent_code ILIKE 'AG-ADMIN%'
       OR display_name ILIKE '%admin%'
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.notifications
      WHERE user_id = v_admin_id AND message = p_message AND created_at > now() - interval '15 seconds'
    ) THEN
      INSERT INTO public.notifications (user_id, message, link)
      VALUES (v_admin_id, p_message, p_link);
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION notify_platform_admins(text, text) TO authenticated, anon;
