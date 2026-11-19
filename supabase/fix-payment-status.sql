-- ============================================================
-- Fix "This project already has a paid deal" Error
-- Run this in your Supabase SQL Editor: paste and click Run
-- ============================================================

-- 1. Reset project status back to 'open' for any deal that is still unpaid.
-- (The project should only become 'in_progress' AFTER payment is confirmed, not before!)
UPDATE projects
SET status = 'open'
WHERE id IN (
  SELECT project_id FROM deals WHERE payment_status = 'unpaid'
);

-- 2. Clean up any duplicate unpaid deals for the same project (keep only the latest)
DELETE FROM deals d1
WHERE d1.payment_status = 'unpaid'
  AND EXISTS (
    SELECT 1 FROM deals d2
    WHERE d2.project_id = d1.project_id
      AND d2.id != d1.id
      AND d2.created_at > d1.created_at
  );

-- 3. Also update accept_chat_deal function so it does not prematurely mark projects as 'in_progress'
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

  -- 4. Update thread and project budget (keep status open until payment is confirmed)
  UPDATE threads SET project_id = p_project_id WHERE id = p_thread_id;
  UPDATE projects SET budget = p_amount WHERE id = p_project_id;

  RETURN to_jsonb(v_deal);
END;
$$;

GRANT EXECUTE ON FUNCTION accept_chat_deal(uuid, uuid, uuid, uuid, integer) TO authenticated;
