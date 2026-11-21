-- ============================================================
-- Feature: Admins Can Delete Any User Account (FIXED)
-- Run this in your Supabase SQL Editor: paste and click Run
-- ============================================================

-- Drop old versions if any
DROP FUNCTION IF EXISTS admin_delete_user(uuid) CASCADE;
DROP FUNCTION IF EXISTS admin_delete_user CASCADE;

-- 1. Helper function to check if caller is an admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT 
    coalesce(auth.jwt() ->> 'email' IN ('2109026.doa.ruet@gmail.com', 'screwedone7@gmail.com'), false)
    OR coalesce((auth.jwt() -> 'user_metadata' ->> 'is_admin')::boolean, false)
    OR coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE id = auth.uid()
        AND (
          account_type = 'admin'
          OR agent_code ILIKE 'AG-ADMIN%'
          OR display_name ILIKE '%admin%'
        )
    );
$$;

GRANT EXECUTE ON FUNCTION is_admin() TO authenticated, anon;

-- 2. Add DELETE policy on profiles table for admins and grant DELETE
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
GRANT DELETE ON TABLE profiles TO authenticated;

DROP POLICY IF EXISTS "admin_delete_profiles" ON profiles;
CREATE POLICY "admin_delete_profiles" ON profiles
  FOR DELETE TO authenticated
  USING (is_admin());

-- 3. Atomic RPC function to delete a user and clean up all dependencies
CREATE OR REPLACE FUNCTION admin_delete_user(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_caller_id uuid;
  v_is_admin boolean;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Verify admin status
  v_is_admin := is_admin();
  IF NOT coalesce(v_is_admin, false) THEN
    RAISE EXCEPTION 'Unauthorized: only admins can delete user accounts';
  END IF;

  -- Safety check: Admin cannot delete themselves
  IF v_caller_id = p_user_id THEN
    RAISE EXCEPTION 'Cannot delete your own admin account';
  END IF;

  -- ── STEP 0: Nullify any nullable FK references pointing TO this user ──────
  -- profile_verifications.reviewed_by
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profile_verifications' AND column_name = 'reviewed_by') THEN
    UPDATE profile_verifications SET reviewed_by = NULL WHERE reviewed_by = p_user_id;
  END IF;

  -- firms.verified_by
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'firms' AND column_name = 'verified_by') THEN
    UPDATE firms SET verified_by = NULL WHERE verified_by = p_user_id;
  END IF;

  -- portfolio_votes.void_by
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'portfolio_votes' AND column_name = 'void_by') THEN
    UPDATE portfolio_votes SET void_by = NULL WHERE void_by = p_user_id;
  END IF;

  -- ── STEP 1: Portfolio showcase items & votes ──────────────────────────────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portfolio_votes') THEN
    DELETE FROM portfolio_votes WHERE voter_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portfolio_pages') THEN
    DELETE FROM portfolio_pages WHERE item_id IN (
      SELECT id FROM portfolio_items WHERE profile_id = p_user_id
    );
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portfolio_items') THEN
    DELETE FROM portfolio_items WHERE profile_id = p_user_id;
  END IF;

  -- ── STEP 2: Deals cascade (child rows first, then the deal rows) ──────────
  -- deals table uses owner_id / helper_id (not client_id / agent_id)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'deals') THEN

    -- skill_ratings -> rating_id -> ratings -> deal_id
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'skill_ratings') THEN
      DELETE FROM skill_ratings
      WHERE rating_id IN (
        SELECT id FROM ratings
        WHERE deal_id IN (
          SELECT id FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id
        )
      );
    END IF;

    -- ratings -> deal_id
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ratings') THEN
      DELETE FROM ratings
      WHERE deal_id IN (
        SELECT id FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id
      );
    END IF;

    -- disputes -> deal_id
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'disputes') THEN
      DELETE FROM disputes
      WHERE deal_id IN (
        SELECT id FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id
      );
    END IF;

    -- payments -> deal_id
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'payments') THEN
      DELETE FROM payments
      WHERE deal_id IN (
        SELECT id FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id
      );
    END IF;

    -- Now delete the deals themselves (owner_id / helper_id)
    DELETE FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id;
  END IF;

  -- ── STEP 3: Offers (uses agent_id; project-linked ones go via project delete) ──
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'offers') THEN
    DELETE FROM offers WHERE agent_id = p_user_id;
  END IF;

  -- ── STEP 4: Projects owned by this user ───────────────────────────────────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'projects') THEN
    -- Delete child rows of projects first
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'project_files') THEN
      DELETE FROM project_files WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'offers') THEN
      DELETE FROM offers WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'notifications') THEN
      IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'notifications' AND column_name = 'project_id') THEN
        DELETE FROM notifications WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
      END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'threads') THEN
      UPDATE threads SET project_id = NULL WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
    END IF;
    DELETE FROM projects WHERE owner_id = p_user_id;
  END IF;

  -- ── STEP 5: Ratings the user gave or received outside project context ──────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ratings') THEN
    DELETE FROM ratings WHERE rater_id = p_user_id OR ratee_id = p_user_id;
  END IF;

  -- ── STEP 6: Messages and threads ──────────────────────────────────────────
  -- threads use owner_id / helper_id (not client_id / agent_id)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'messages') THEN
    DELETE FROM messages WHERE sender_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'threads') THEN
    DELETE FROM threads WHERE owner_id = p_user_id OR helper_id = p_user_id;
  END IF;

  -- ── STEP 7: Withdrawals ───────────────────────────────────────────────────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'withdrawals') THEN
    DELETE FROM withdrawals WHERE user_id = p_user_id;
  END IF;

  -- ── STEP 8: Remaining disputes raised by this user ────────────────────────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'disputes') THEN
    DELETE FROM disputes WHERE raised_by = p_user_id;
  END IF;

  -- ── STEP 9: Helpline feedback ─────────────────────────────────────────────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'helpline_feedback') THEN
    DELETE FROM helpline_feedback WHERE user_id = p_user_id;
  END IF;

  -- ── STEP 10: Verifications ────────────────────────────────────────────────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profile_verifications') THEN
    DELETE FROM profile_verifications WHERE user_id = p_user_id;
  END IF;

  -- ── STEP 11: Firms ────────────────────────────────────────────────────────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'firms') THEN
    DELETE FROM firms WHERE profile_id = p_user_id;
  END IF;

  -- ── STEP 12: Notifications ────────────────────────────────────────────────
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'notifications') THEN
    DELETE FROM notifications WHERE user_id = p_user_id;
  END IF;

  -- ── STEP 13: Delete the profile and auth.users record ─────────────────────
  DELETE FROM profiles WHERE id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_delete_user(uuid) TO authenticated;
