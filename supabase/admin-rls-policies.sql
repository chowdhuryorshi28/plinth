-- ============================================================
-- Admin RLS Policies for Plinth
-- Run this in your Supabase SQL Editor
-- This allows admin emails to read all tables
-- ============================================================

-- Helper function: returns true if the current user is an admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = auth.uid()
    AND email IN ('2109026.doa.ruet@gmail.com', 'screwedone7@gmail.com')
  );
$$;

-- ── profiles ──────────────────────────────────────────────
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_profiles" ON profiles;
CREATE POLICY "admin_read_profiles" ON profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR is_admin());

DROP POLICY IF EXISTS "admin_delete_profiles" ON profiles;
CREATE POLICY "admin_delete_profiles" ON profiles
  FOR DELETE TO authenticated
  USING (is_admin());

-- ── projects ──────────────────────────────────────────────
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_projects" ON projects;
CREATE POLICY "admin_read_projects" ON projects
  FOR SELECT TO authenticated
  USING (client_id = auth.uid() OR is_admin());

-- ── deals ─────────────────────────────────────────────────
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_deals" ON deals;
CREATE POLICY "admin_read_deals" ON deals
  FOR SELECT TO authenticated
  USING (client_id = auth.uid() OR agent_id = auth.uid() OR is_admin());

-- ── disputes ──────────────────────────────────────────────
ALTER TABLE disputes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_disputes" ON disputes;
CREATE POLICY "admin_read_disputes" ON disputes
  FOR SELECT TO authenticated
  USING (raised_by = auth.uid() OR is_admin());

-- ── withdrawals ───────────────────────────────────────────
ALTER TABLE withdrawals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_withdrawals" ON withdrawals;
CREATE POLICY "admin_read_withdrawals" ON withdrawals
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR is_admin());

-- ── payments ──────────────────────────────────────────────
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_payments" ON payments;
CREATE POLICY "admin_read_payments" ON payments
  FOR SELECT TO authenticated
  USING (payer_id = auth.uid() OR payee_id = auth.uid() OR is_admin());

-- ── profile_verifications ─────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profile_verifications') THEN
    EXECUTE 'ALTER TABLE profile_verifications ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "admin_read_verifications" ON profile_verifications';
    EXECUTE $p$
      CREATE POLICY "admin_read_verifications" ON profile_verifications
        FOR SELECT TO authenticated
        USING (user_id = auth.uid() OR is_admin())
    $p$;
  END IF;
END $$;

-- ── messages / threads ────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'messages') THEN
    EXECUTE 'ALTER TABLE messages ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "admin_read_messages" ON messages';
    EXECUTE $p$
      CREATE POLICY "admin_read_messages" ON messages
        FOR SELECT TO authenticated
        USING (sender_id = auth.uid() OR recipient_id = auth.uid() OR is_admin())
    $p$;
  END IF;
END $$;

-- ── helpline_feedback ────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'helpline_feedback') THEN
    EXECUTE 'ALTER TABLE helpline_feedback ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "admin_manage_helpline_feedback" ON helpline_feedback';
    EXECUTE $p$
      CREATE POLICY "admin_manage_helpline_feedback" ON helpline_feedback
        FOR ALL TO authenticated
        USING (user_id = auth.uid() OR is_admin())
        WITH CHECK (true);
    $p$;
  END IF;
END $$;

-- ============================================================
-- Done! Admin emails now have full read access to all tables.
-- ============================================================

