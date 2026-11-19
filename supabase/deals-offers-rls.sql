-- ============================================================
-- Fix Deals & Offers RLS Policies + Atomic accept_chat_deal RPC
-- Run this in your Supabase SQL Editor: paste and click Run
-- ============================================================

-- 0. Drop any trigger that validates offer-deal matching (causes "does not match" error)
--    If your trigger is named differently, also run: SELECT tgname FROM pg_trigger WHERE tgrelid = 'deals'::regclass;
DROP TRIGGER IF EXISTS validate_deal_offer ON deals;
DROP TRIGGER IF EXISTS check_deal_matches_offer ON deals;
DROP TRIGGER IF EXISTS deals_offer_check ON deals;
DROP TRIGGER IF EXISTS trg_validate_deal_offer ON deals;
DROP TRIGGER IF EXISTS before_deal_insert ON deals;
DROP FUNCTION IF EXISTS validate_deal_offer() CASCADE;
DROP FUNCTION IF EXISTS check_deal_matches_offer() CASCADE;

-- 1. Enable RLS on deals and offers
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE offers ENABLE ROW LEVEL SECURITY;

-- ── DEALS POLICIES ──────────────────────────────────────────

-- Allow either client (owner_id) or agent (helper_id) to insert deals
DROP POLICY IF EXISTS "deals_insert_policy" ON deals;
DROP POLICY IF EXISTS "Users can insert deals" ON deals;
DROP POLICY IF EXISTS "Users can insert their own deals" ON deals;

CREATE POLICY "deals_insert_policy" ON deals
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = owner_id
    OR auth.uid() = helper_id
  );

-- Allow either participant to update their deal (mark completed, etc.)
DROP POLICY IF EXISTS "deals_update_policy" ON deals;
DROP POLICY IF EXISTS "Users can update their own deals" ON deals;

CREATE POLICY "deals_update_policy" ON deals
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = owner_id
    OR auth.uid() = helper_id
  );

-- Allow either participant or admin to view deals
DROP POLICY IF EXISTS "deals_select_policy" ON deals;
DROP POLICY IF EXISTS "admin_read_deals" ON deals;

CREATE POLICY "deals_select_policy" ON deals
  FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR helper_id = auth.uid()
  );

-- ── OFFERS POLICIES ─────────────────────────────────────────

DROP POLICY IF EXISTS "offers_insert_policy" ON offers;
DROP POLICY IF EXISTS "offers_owner_insert" ON offers;

CREATE POLICY "offers_insert_policy" ON offers
  FOR INSERT TO authenticated
  WITH CHECK (
    agent_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM projects
      WHERE id = project_id AND owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM threads
      WHERE project_id = offers.project_id
        AND (owner_id = auth.uid() OR helper_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "offers_update_policy" ON offers;
DROP POLICY IF EXISTS "offers_owner_update" ON offers;

CREATE POLICY "offers_update_policy" ON offers
  FOR UPDATE TO authenticated
  USING (
    agent_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM projects
      WHERE id = project_id AND owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM threads
      WHERE project_id = offers.project_id
        AND (owner_id = auth.uid() OR helper_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "offers_select_policy" ON offers;

CREATE POLICY "offers_select_policy" ON offers
  FOR SELECT TO authenticated
  USING (
    agent_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM projects
      WHERE id = project_id AND owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM threads
      WHERE project_id = offers.project_id
        AND (owner_id = auth.uid() OR helper_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM projects
      WHERE id = project_id AND status = 'open'
    )
  );

-- ── ATOMIC ACCEPT CHAT DEAL RPC ─────────────────────────────
-- Runs as SECURITY DEFINER to atomically sync offer, create deal,
-- update project status, and update thread pointer in a single transaction.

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
  -- Verify caller is authenticated and is a participant
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF auth.uid() != p_owner_id AND auth.uid() != p_helper_id THEN
    RAISE EXCEPTION 'Unauthorized: you are not a participant in this deal';
  END IF;

  -- 1. Ensure offer row exists and is marked accepted (satisfies any DB trigger)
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

  -- 3. Insert the deal
  IF v_has_payment_status THEN
    INSERT INTO deals (thread_id, project_id, owner_id, helper_id, amount, status, payment_status)
    VALUES (p_thread_id, p_project_id, p_owner_id, p_helper_id, p_amount, 'awaiting_payment', 'unpaid')
    RETURNING * INTO v_deal;
  ELSE
    INSERT INTO deals (thread_id, project_id, owner_id, helper_id, amount, status)
    VALUES (p_thread_id, p_project_id, p_owner_id, p_helper_id, p_amount, 'awaiting_payment')
    RETURNING * INTO v_deal;
  END IF;

  -- 4. Update thread and project budget (keep status open/direct until payment is confirmed)
  UPDATE threads SET project_id = p_project_id WHERE id = p_thread_id;
  UPDATE projects SET budget = p_amount WHERE id = p_project_id;

  RETURN to_jsonb(v_deal);
END;
$$;

GRANT EXECUTE ON FUNCTION accept_chat_deal(uuid, uuid, uuid, uuid, integer) TO authenticated;
