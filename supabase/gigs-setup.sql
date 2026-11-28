-- ============================================================
-- Gigs table setup
-- Run in Supabase SQL Editor → paste → Run
-- ============================================================

CREATE TABLE IF NOT EXISTS gigs (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title           text        NOT NULL,
  category        text        NOT NULL,
  description     text        NOT NULL,
  starting_price  integer     NOT NULL,
  delivery_days   integer     NOT NULL DEFAULT 7,
  tags            text[]      NOT NULL DEFAULT '{}',
  sample_images   text[]      NOT NULL DEFAULT '{}',
  status          text        NOT NULL DEFAULT 'active',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON TABLE gigs TO authenticated, service_role;
GRANT SELECT ON TABLE gigs TO anon;

ALTER TABLE gigs ENABLE ROW LEVEL SECURITY;

-- Anyone can read active gigs
DROP POLICY IF EXISTS "gigs_select_active" ON gigs;
CREATE POLICY "gigs_select_active" ON gigs
  FOR SELECT USING (status = 'active' OR owner_id = auth.uid());

-- Owner can insert their own gigs
DROP POLICY IF EXISTS "gigs_insert_own" ON gigs;
CREATE POLICY "gigs_insert_own" ON gigs
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

-- Owner can update/delete their own gigs
DROP POLICY IF EXISTS "gigs_update_own" ON gigs;
CREATE POLICY "gigs_update_own" ON gigs
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "gigs_delete_own" ON gigs;
CREATE POLICY "gigs_delete_own" ON gigs
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- Storage bucket for gig sample images (run once)
INSERT INTO storage.buckets (id, name, public)
VALUES ('gig-images', 'gig-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "gig_images_public_read" ON storage.objects;
CREATE POLICY "gig_images_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'gig-images');

DROP POLICY IF EXISTS "gig_images_owner_upload" ON storage.objects;
CREATE POLICY "gig_images_owner_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'gig-images');

DROP POLICY IF EXISTS "gig_images_owner_delete" ON storage.objects;
CREATE POLICY "gig_images_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'gig-images');
