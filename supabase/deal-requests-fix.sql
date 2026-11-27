-- ============================================================
-- PATCH: deal_requests table + RLS fix
-- Run this in Supabase SQL Editor → paste → Run
-- Fixes: "permission denied for table deal_requests"
-- ============================================================

-- 1. Create the deal_requests table at the top level
--    (not inside a function — that is what caused the permission error)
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

-- 2. Grant table-level access
GRANT ALL ON TABLE deal_requests TO authenticated, service_role;
GRANT SELECT ON TABLE deal_requests TO anon;

-- 3. Enable RLS
ALTER TABLE deal_requests ENABLE ROW LEVEL SECURITY;

-- 4. Policy: deal participants (owner or helper) can do everything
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

-- 5. Update request_deal_cancel RPC — remove inline DDL, just insert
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

  -- Insert new cancellation request
  INSERT INTO deal_requests (deal_id, requested_by, kind, reason, status)
  VALUES (p_deal_id, auth.uid(), 'cancel', trim(p_reason), 'pending');

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION request_deal_cancel(uuid, text) TO authenticated;

-- 6. Update respond_deal_cancel RPC as well (clean version)
DROP FUNCTION IF EXISTS respond_deal_cancel(uuid, boolean);
CREATE OR REPLACE FUNCTION respond_deal_cancel(p_request_id uuid, p_accept boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req  record;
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

  -- Only the other party (not the requester) can respond
  IF auth.uid() = v_req.requested_by THEN
    RAISE EXCEPTION 'Cannot respond to your own request';
  END IF;

  IF auth.uid() != v_deal.owner_id AND auth.uid() != v_deal.helper_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  -- Mark request resolved
  UPDATE deal_requests
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
      resolved_at = now()
  WHERE id = p_request_id;

  -- If accepted, cancel the deal immediately, refund if paid, and reopen project
  IF p_accept THEN
    IF v_deal.payment_status = 'paid' THEN
      UPDATE deals
      SET status = 'cancelled', payment_status = 'refunded'
      WHERE id = v_req.deal_id;

      IF to_regclass('public.wallet_entries') IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM wallet_entries WHERE deal_id = v_req.deal_id AND kind = 'refund'
        ) THEN
          INSERT INTO wallet_entries (user_id, deal_id, kind, amount, note, available_at)
          VALUES (v_deal.owner_id, v_req.deal_id, 'refund', v_deal.amount, 'Refund for cancelled deal', now());
        END IF;
      END IF;
    ELSE
      UPDATE deals
      SET status = 'cancelled', payment_status = 'cancelled'
      WHERE id = v_req.deal_id;
    END IF;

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

-- Done. The deal_requests table is now provisioned with proper RLS.
-- Both RPCs work cleanly without inline DDL.
