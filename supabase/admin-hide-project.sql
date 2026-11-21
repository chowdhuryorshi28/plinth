-- ============================================================
-- Feature: Admins Can Hide / Unhide Any Project
-- Run this in your Supabase SQL Editor
-- ============================================================

-- Drop old versions with any return type or signature
DROP FUNCTION IF EXISTS admin_set_project_hidden(uuid, boolean, text) CASCADE;
DROP FUNCTION IF EXISTS admin_set_project_hidden(uuid, boolean) CASCADE;
DROP FUNCTION IF EXISTS admin_set_project_hidden CASCADE;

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
