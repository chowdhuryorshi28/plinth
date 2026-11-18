-- ============================================================
-- Helpline & Feedback Schema for Plinth
-- Run this in your Supabase SQL Editor
-- ============================================================

CREATE TABLE IF NOT EXISTS helpline_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'feedback', -- 'helpline', 'feedback', 'bug', 'suggestion'
  category TEXT NOT NULL DEFAULT 'General',
  subject TEXT,
  message TEXT NOT NULL,
  rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  contact_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'in_progress', 'resolved', 'dismissed'
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_helpline_feedback_user_id ON helpline_feedback(user_id);
CREATE INDEX IF NOT EXISTS idx_helpline_feedback_status ON helpline_feedback(status);
CREATE INDEX IF NOT EXISTS idx_helpline_feedback_created_at ON helpline_feedback(created_at DESC);

-- Enable RLS
ALTER TABLE helpline_feedback ENABLE ROW LEVEL SECURITY;

-- 1. Insertion: Anyone (both authenticated users and guests) can submit helpline requests or feedback
DROP POLICY IF EXISTS "anyone_can_submit_feedback" ON helpline_feedback;
CREATE POLICY "anyone_can_submit_feedback" ON helpline_feedback
  FOR INSERT TO anon, authenticated
  WITH CHECK (true);

-- 2. Reading: Users can view their own submissions; Admins can view all submissions
DROP POLICY IF EXISTS "users_and_admin_view_feedback" ON helpline_feedback;
CREATE POLICY "users_and_admin_view_feedback" ON helpline_feedback
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = auth.uid()
      AND email IN ('2109026.doa.ruet@gmail.com', 'screwedone7@gmail.com')
    )
  );

-- 3. Updating: Admins can update status and notes
DROP POLICY IF EXISTS "admins_update_feedback" ON helpline_feedback;
CREATE POLICY "admins_update_feedback" ON helpline_feedback
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = auth.uid()
      AND email IN ('2109026.doa.ruet@gmail.com', 'screwedone7@gmail.com')
    )
  );

-- 4. Deleting: Admins can delete if spam/test
DROP POLICY IF EXISTS "admins_delete_feedback" ON helpline_feedback;
CREATE POLICY "admins_delete_feedback" ON helpline_feedback
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = auth.uid()
      AND email IN ('2109026.doa.ruet@gmail.com', 'screwedone7@gmail.com')
    )
  );

-- ============================================================
-- Helper RPC: submit_helpline_feedback
-- ============================================================
CREATE OR REPLACE FUNCTION submit_helpline_feedback(
  p_type TEXT,
  p_category TEXT,
  p_subject TEXT,
  p_message TEXT,
  p_rating INTEGER DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO helpline_feedback (
    user_id,
    type,
    category,
    subject,
    message,
    rating,
    contact_name,
    contact_email,
    contact_phone
  ) VALUES (
    auth.uid(),
    COALESCE(p_type, 'feedback'),
    COALESCE(p_category, 'General'),
    p_subject,
    p_message,
    p_rating,
    p_name,
    p_email,
    p_phone
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;
