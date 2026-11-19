-- ============================================================
-- Allow Project Owners and Conversation Participants to Create and Manage Offers
-- Run in Supabase SQL Editor: paste and click Run
-- ============================================================

-- 1. Enable RLS on offers
ALTER TABLE offers ENABLE ROW LEVEL SECURITY;

-- 2. Allow agents to insert their own offers OR project owners / thread participants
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

-- 3. Allow agents and project owners to update offers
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

-- 4. Allow reading offers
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
