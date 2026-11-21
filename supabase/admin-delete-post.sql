-- ============================================================
-- Feature: Admins and Owners Can Delete Any Post / Project
-- Run this in your Supabase SQL Editor: paste and click Run
-- ============================================================

-- Drop old versions if any
DROP FUNCTION IF EXISTS admin_delete_project(uuid) CASCADE;
DROP FUNCTION IF EXISTS admin_delete_project CASCADE;

-- 1. Helper function to check if caller is an admin (safe: uses JWT & existing profile columns)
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

-- 2. Atomic RPC function to delete a project and clean up its dependencies safely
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

  -- Check if caller is admin
  v_is_admin := is_admin();

  -- Check if caller is project owner
  SELECT (owner_id = v_caller_id) INTO v_is_owner
  FROM projects
  WHERE id = p_project_id;

  IF NOT coalesce(v_is_admin, false) AND NOT coalesce(v_is_owner, false) THEN
    RAISE EXCEPTION 'Unauthorized: only project owners or admins can delete posts';
  END IF;

  -- 1. Unlink threads (do not delete the thread, just clear pointer)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'threads') THEN
    UPDATE threads SET project_id = NULL WHERE project_id = p_project_id;
  END IF;

  -- 2. Delete messages referencing this project
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'messages') THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'messages' AND column_name = 'project_id'
    ) THEN
      DELETE FROM messages WHERE project_id = p_project_id;
    END IF;
  END IF;

  -- 3. Delete disputes
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'disputes') THEN
    DELETE FROM disputes WHERE deal_id IN (SELECT id FROM deals WHERE project_id = p_project_id);
  END IF;

  -- 4. Delete skill_ratings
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

-- 3. Enable RLS and add DELETE policy on projects table
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
GRANT DELETE ON TABLE projects TO authenticated;

DROP POLICY IF EXISTS "projects_delete_policy" ON projects;
DROP POLICY IF EXISTS "Owners and admins can delete projects" ON projects;
DROP POLICY IF EXISTS "Users can delete their own projects" ON projects;

CREATE POLICY "projects_delete_policy" ON projects
  FOR DELETE TO authenticated
  USING (
    owner_id = auth.uid()
    OR is_admin()
  );
