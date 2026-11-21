-- ============================================================
-- Plinth: Complete Admin Setup (Delete Projects, Delete Users, Hide Posts)
-- Run this ONCE in your Supabase SQL Editor: paste and click Run
-- ============================================================

-- 0. Drop any existing functions whose return types or signatures may conflict (resolves error 42P13)
DROP FUNCTION IF EXISTS admin_set_project_hidden(uuid, boolean, text) CASCADE;
DROP FUNCTION IF EXISTS admin_set_project_hidden(uuid, boolean) CASCADE;
DROP FUNCTION IF EXISTS admin_set_project_hidden CASCADE;

DROP FUNCTION IF EXISTS admin_delete_project(uuid) CASCADE;
DROP FUNCTION IF EXISTS admin_delete_project CASCADE;

DROP FUNCTION IF EXISTS admin_delete_user(uuid) CASCADE;
DROP FUNCTION IF EXISTS admin_delete_user CASCADE;

DROP FUNCTION IF EXISTS is_admin() CASCADE;
DROP FUNCTION IF EXISTS is_admin CASCADE;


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


-- 2. Enable RLS and add DELETE policies on profiles and projects
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
GRANT DELETE ON TABLE profiles TO authenticated;

DROP POLICY IF EXISTS "admin_delete_profiles" ON profiles;
CREATE POLICY "admin_delete_profiles" ON profiles
  FOR DELETE TO authenticated
  USING (is_admin());

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
GRANT DELETE ON TABLE projects TO authenticated;

DROP POLICY IF EXISTS "projects_delete_policy" ON projects;
DROP POLICY IF EXISTS "admin_delete_projects" ON projects;
DROP POLICY IF EXISTS "Owners and admins can delete projects" ON projects;
CREATE POLICY "admin_delete_projects" ON projects
  FOR DELETE TO authenticated
  USING (
    owner_id = auth.uid() OR is_admin()
  );


-- 3. Procedure to safely and permanently delete any project and all its dependencies
CREATE OR REPLACE FUNCTION admin_delete_project(p_project_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_is_admin boolean;
  v_is_owner boolean;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_is_admin := is_admin();

  SELECT (owner_id = v_caller_id) INTO v_is_owner
  FROM projects
  WHERE id = p_project_id;

  IF NOT coalesce(v_is_admin, false) AND NOT coalesce(v_is_owner, false) THEN
    RAISE EXCEPTION 'Unauthorized: only project owners or admins can delete posts';
  END IF;

  -- 1. Unlink threads
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'threads') THEN
    UPDATE threads SET project_id = NULL WHERE project_id = p_project_id;
  END IF;

  -- 2. Clear messages referencing project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'messages') THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'messages' AND column_name = 'project_id'
    ) THEN
      DELETE FROM messages WHERE project_id = p_project_id;
    END IF;
  END IF;

  -- 3. Delete disputes tied to deals of this project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'disputes') THEN
    DELETE FROM disputes WHERE deal_id IN (SELECT id FROM deals WHERE project_id = p_project_id);
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'disputes' AND column_name = 'project_id'
    ) THEN
      DELETE FROM disputes WHERE project_id = p_project_id;
    END IF;
  END IF;

  -- 4. Delete skill_ratings tied to ratings of deals of this project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'skill_ratings') THEN
    DELETE FROM skill_ratings WHERE rating_id IN (
      SELECT id FROM ratings WHERE deal_id IN (SELECT id FROM deals WHERE project_id = p_project_id)
    );
  END IF;

  -- 5. Delete ratings tied to deals of this project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ratings') THEN
    DELETE FROM ratings WHERE deal_id IN (SELECT id FROM deals WHERE project_id = p_project_id);
  END IF;

  -- 6. Delete payments tied to deals of this project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'payments') THEN
    DELETE FROM payments WHERE deal_id IN (SELECT id FROM deals WHERE project_id = p_project_id);
  END IF;

  -- 7. Delete deals for this project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'deals') THEN
    DELETE FROM deals WHERE project_id = p_project_id;
  END IF;

  -- 8. Delete offers for this project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'offers') THEN
    DELETE FROM offers WHERE project_id = p_project_id;
  END IF;

  -- 9. Delete project files
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'project_files') THEN
    DELETE FROM project_files WHERE project_id = p_project_id;
  END IF;

  -- 10. Delete notifications referencing project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'notifications') THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'notifications' AND column_name = 'project_id'
    ) THEN
      DELETE FROM notifications WHERE project_id = p_project_id;
    END IF;
  END IF;

  -- 11. Delete the project itself
  DELETE FROM projects WHERE id = p_project_id;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_delete_project(uuid) TO authenticated;


-- 4. Procedure to hide / unhide projects
CREATE OR REPLACE FUNCTION admin_set_project_hidden(
  p_project uuid,
  p_hide boolean,
  p_reason text DEFAULT ''
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  v_is_admin := is_admin();
  IF NOT coalesce(v_is_admin, false) THEN
    RAISE EXCEPTION 'Unauthorized: only admins can hide/unhide projects';
  END IF;

  IF p_hide THEN
    UPDATE projects
    SET status = 'hidden'
    WHERE id = p_project;
  ELSE
    UPDATE projects
    SET status = 'open'
    WHERE id = p_project AND status = 'hidden';
  END IF;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_set_project_hidden(uuid, boolean, text) TO authenticated;


-- 5. Procedure to safely and permanently delete any user account and all their linked data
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

  v_is_admin := is_admin();
  IF NOT coalesce(v_is_admin, false) THEN
    RAISE EXCEPTION 'Unauthorized: only admins can delete user accounts';
  END IF;

  IF v_caller_id = p_user_id THEN
    RAISE EXCEPTION 'Cannot delete your own admin account';
  END IF;

  -- Nullify audit / reviewer references so foreign keys don't block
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

  -- Portfolio votes & pages & items
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portfolio_votes') THEN
    DELETE FROM portfolio_votes WHERE voter_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portfolio_pages') THEN
    DELETE FROM portfolio_pages WHERE item_id IN (SELECT id FROM portfolio_items WHERE profile_id = p_user_id);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portfolio_items') THEN
    DELETE FROM portfolio_items WHERE profile_id = p_user_id;
  END IF;

  -- Deals cascade: child rows first (deals uses owner_id / helper_id)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'deals') THEN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'skill_ratings') THEN
      DELETE FROM skill_ratings WHERE rating_id IN (
        SELECT id FROM ratings WHERE deal_id IN (
          SELECT id FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id
        )
      );
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ratings') THEN
      DELETE FROM ratings WHERE deal_id IN (
        SELECT id FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id
      );
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'disputes') THEN
      DELETE FROM disputes WHERE deal_id IN (
        SELECT id FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id
      );
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'payments') THEN
      DELETE FROM payments WHERE deal_id IN (
        SELECT id FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id
      );
    END IF;
    DELETE FROM deals WHERE owner_id = p_user_id OR helper_id = p_user_id;
  END IF;

  -- Offers (agent_id column)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'offers') THEN
    DELETE FROM offers WHERE agent_id = p_user_id;
  END IF;

  -- Projects owned by this user
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'projects') THEN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'project_files') THEN
      DELETE FROM project_files WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'offers') THEN
      DELETE FROM offers WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'threads') THEN
      UPDATE threads SET project_id = NULL WHERE project_id IN (SELECT id FROM projects WHERE owner_id = p_user_id);
    END IF;
    DELETE FROM projects WHERE owner_id = p_user_id;
  END IF;

  -- Ratings the user gave or received
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ratings') THEN
    DELETE FROM ratings WHERE rater_id = p_user_id OR ratee_id = p_user_id;
  END IF;

  -- Messages & threads (threads use owner_id / helper_id)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'messages') THEN
    DELETE FROM messages WHERE sender_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'threads') THEN
    DELETE FROM threads WHERE owner_id = p_user_id OR helper_id = p_user_id;
  END IF;

  -- Withdrawals & remaining disputes
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'withdrawals') THEN
    DELETE FROM withdrawals WHERE user_id = p_user_id;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'disputes') THEN
    DELETE FROM disputes WHERE raised_by = p_user_id;
  END IF;

  -- Helpline
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'helpline_feedback') THEN
    DELETE FROM helpline_feedback WHERE user_id = p_user_id;
  END IF;

  -- Verifications
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profile_verifications') THEN
    DELETE FROM profile_verifications WHERE user_id = p_user_id;
  END IF;

  -- Firms
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'firms') THEN
    DELETE FROM firms WHERE profile_id = p_user_id;
  END IF;

  -- Notifications
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'notifications') THEN
    DELETE FROM notifications WHERE user_id = p_user_id;
  END IF;

  -- Delete profile & auth users
  DELETE FROM profiles WHERE id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_delete_user(uuid) TO authenticated;
