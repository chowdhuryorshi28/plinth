-- ============================================================
-- Feature: Admins Can Delete Any User Account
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

  -- Nullify audit references
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profile_verifications') THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profile_verifications' AND column_name = 'reviewed_by') THEN
      UPDATE profile_verifications SET reviewed_by = NULL WHERE reviewed_by = p_user_id;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'firms') THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'firms' AND column_name = 'verified_by') THEN
      UPDATE firms SET verified_by = NULL WHERE verified_by = p_user_id;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portfolio_votes') THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'portfolio_votes' AND column_name = 'void_by') THEN
      UPDATE portfolio_votes SET void_by = NULL WHERE void_by = p_user_id;
    END IF;
  END IF;

  -- 1. Portfolio votes & showcase items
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

  -- 2. Ratings / reviews
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ratings') THEN
    DELETE FROM ratings WHERE rater_id = p_user_id OR ratee_id = p_user_id;
  END IF;

  -- 3. Projects & project files owned by this user
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'projects') THEN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'project_files') THEN
      DELETE FROM project_files WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'threads') THEN
      UPDATE threads SET project_id = NULL WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
    END IF;
    DELETE FROM projects WHERE owner_id = p_user_id;
  END IF;

  -- 4. Deals and offers
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'payments') THEN
    DELETE FROM payments WHERE payer_id = p_user_id OR payee_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'offers') THEN
    DELETE FROM offers WHERE sender_id = p_user_id OR recipient_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'deals') THEN
    DELETE FROM deals WHERE client_id = p_user_id OR agent_id = p_user_id;
  END IF;

  -- 5. Messages and threads
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'messages') THEN
    DELETE FROM messages WHERE sender_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'threads') THEN
    DELETE FROM threads WHERE client_id = p_user_id OR agent_id = p_user_id;
  END IF;

  -- 6. Withdrawals and disputes
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'withdrawals') THEN
    DELETE FROM withdrawals WHERE user_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'disputes') THEN
    DELETE FROM disputes WHERE raised_by = p_user_id;
  END IF;

  -- 7. Helpline feedback
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'helpline_feedback') THEN
    DELETE FROM helpline_feedback WHERE user_id = p_user_id;
  END IF;

  -- 8. Verifications
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profile_verifications') THEN
    DELETE FROM profile_verifications WHERE user_id = p_user_id;
  END IF;

  -- 9. Firms
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'firms') THEN
    DELETE FROM firms WHERE profile_id = p_user_id;
  END IF;

  -- 10. Notifications
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'notifications') THEN
    DELETE FROM notifications WHERE user_id = p_user_id;
  END IF;

  -- 11. Delete the profile and auth.users record
  DELETE FROM profiles WHERE id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_delete_user(uuid) TO authenticated;
