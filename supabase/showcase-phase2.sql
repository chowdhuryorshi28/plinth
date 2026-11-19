-- ============================================================
-- Plinth Showcase Voting System — Phase 2 Migration
-- Run in Supabase SQL Editor: paste entire file → Run
-- Safe to re-run: all statements use IF NOT EXISTS / OR REPLACE
-- ============================================================

-- ── 0. HELPER: is_admin() ──────────────────────────────────
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT COALESCE(
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = auth.uid()
        AND (
          email IN ('2109026.doa.ruet@gmail.com', 'screwedone7@gmail.com')
          OR raw_user_meta_data->>'is_admin' = 'true'
          OR raw_app_meta_data->>'role' = 'admin'
        )
    ),
    false
  );
$$;

GRANT EXECUTE ON FUNCTION is_admin() TO anon, authenticated;

-- ============================================================
-- 1. NEW COLUMNS on portfolio_items
-- ============================================================

ALTER TABLE portfolio_items
  ADD COLUMN IF NOT EXISTS is_hidden    boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_moderated boolean NOT NULL DEFAULT false;

-- ============================================================
-- 2. platform_settings TABLE (may not exist yet)
-- ============================================================

CREATE TABLE IF NOT EXISTS platform_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;

-- Only service_role / admin can write; anon can read via RPC only
DROP POLICY IF EXISTS "platform_settings_admin_all" ON platform_settings;
CREATE POLICY "platform_settings_admin_all" ON platform_settings
  FOR ALL TO authenticated
  USING (is_admin())
  WITH CHECK (is_admin());

-- No direct SELECT for anon or non-admin; exposed via get_showcase_settings() below
DROP POLICY IF EXISTS "platform_settings_no_direct_read" ON platform_settings;
-- (default deny covers it)

-- Voting config keys
INSERT INTO platform_settings (key, value) VALUES
  ('vote_min_account_days', '3'),
  ('vote_daily_limit',      '10'),
  ('vote_jury_weight',      '5'),
  ('vote_top_n',            '10')
ON CONFLICT (key) DO NOTHING;

-- ============================================================
-- 3. portfolio_votes TABLE
-- ============================================================

CREATE TABLE IF NOT EXISTS portfolio_votes (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id     uuid        NOT NULL REFERENCES portfolio_items(id) ON DELETE CASCADE,
  voter_id    uuid        NOT NULL REFERENCES profiles(id)        ON DELETE CASCADE,
  weight      int         NOT NULL DEFAULT 1,
  cast_at     timestamptz NOT NULL DEFAULT now(),
  month_key   text        NOT NULL,  -- 'YYYY-MM' in Asia/Dhaka
  voided      boolean     NOT NULL DEFAULT false,
  void_reason text,
  void_by     uuid        REFERENCES profiles(id),
  void_at     timestamptz,
  UNIQUE (item_id, voter_id, month_key)
);

ALTER TABLE portfolio_votes ENABLE ROW LEVEL SECURITY;

GRANT SELECT           ON portfolio_votes TO authenticated;
GRANT ALL              ON portfolio_votes TO service_role;
-- anon: no access at all (default deny)

-- Authenticated users can read (counts only via RPCs; raw only via admin RPCs)
DROP POLICY IF EXISTS "pv_authenticated_select" ON portfolio_votes;
CREATE POLICY "pv_authenticated_select" ON portfolio_votes
  FOR SELECT TO authenticated USING (true);

-- BLOCK all direct INSERT / UPDATE / DELETE from browser
DROP POLICY IF EXISTS "pv_no_direct_insert" ON portfolio_votes;
CREATE POLICY "pv_no_direct_insert" ON portfolio_votes
  FOR INSERT TO authenticated WITH CHECK (false);

DROP POLICY IF EXISTS "pv_no_direct_update" ON portfolio_votes;
CREATE POLICY "pv_no_direct_update" ON portfolio_votes
  FOR UPDATE TO authenticated USING (false);

DROP POLICY IF EXISTS "pv_no_direct_delete" ON portfolio_votes;
CREATE POLICY "pv_no_direct_delete" ON portfolio_votes
  FOR DELETE TO authenticated USING (false);

-- ============================================================
-- 4. monthly_winners TABLE
-- ============================================================

CREATE TABLE IF NOT EXISTS monthly_winners (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id        uuid        NOT NULL REFERENCES portfolio_items(id) ON DELETE CASCADE,
  profile_id     uuid        NOT NULL REFERENCES profiles(id)        ON DELETE CASCADE,
  month_key      text        NOT NULL,
  rank           int         NOT NULL,
  weighted_votes int         NOT NULL,
  snapshot_title text,
  snapshot_thumb text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (month_key, rank)
);

ALTER TABLE monthly_winners ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON monthly_winners TO anon, authenticated;
GRANT ALL    ON monthly_winners TO service_role;

DROP POLICY IF EXISTS "mw_public_read" ON monthly_winners;
CREATE POLICY "mw_public_read" ON monthly_winners
  FOR SELECT USING (true);

-- ============================================================
-- 5. showcase_disqualifications TABLE
-- ============================================================

CREATE TABLE IF NOT EXISTS showcase_disqualifications (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id  uuid        NOT NULL,  -- item_id OR profile_id
  dq_type    text        NOT NULL CHECK (dq_type IN ('item', 'owner')),
  reason     text        NOT NULL,
  active     boolean     NOT NULL DEFAULT true,
  by_admin   uuid        REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE showcase_disqualifications ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON showcase_disqualifications TO authenticated;
GRANT ALL    ON showcase_disqualifications TO service_role;

DROP POLICY IF EXISTS "sd_admin_all" ON showcase_disqualifications;
CREATE POLICY "sd_admin_all" ON showcase_disqualifications
  FOR ALL TO authenticated
  USING (is_admin())
  WITH CHECK (is_admin());

-- ============================================================
-- 6. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_pv_item_month_voided
  ON portfolio_votes (item_id, month_key, voided);

CREATE INDEX IF NOT EXISTS idx_pv_voter_cast_at
  ON portfolio_votes (voter_id, cast_at);

CREATE INDEX IF NOT EXISTS idx_pv_month_key
  ON portfolio_votes (month_key);

CREATE INDEX IF NOT EXISTS idx_mw_month_rank
  ON monthly_winners (month_key, rank);

CREATE INDEX IF NOT EXISTS idx_pv_voter_month
  ON portfolio_votes (voter_id, month_key);

-- ============================================================
-- 7. HELPER: get current month_key in Asia/Dhaka
-- ============================================================

CREATE OR REPLACE FUNCTION current_dhaka_month()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM');
$$;

-- ============================================================
-- 8. get_showcase_settings() — readable by anyone (anon safe)
-- ============================================================

CREATE OR REPLACE FUNCTION get_showcase_settings()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT jsonb_object_agg(key, value)
  FROM platform_settings
  WHERE key IN (
    'vote_min_account_days',
    'vote_daily_limit',
    'vote_jury_weight',
    'vote_top_n'
  );
$$;

GRANT EXECUTE ON FUNCTION get_showcase_settings() TO anon, authenticated;

-- ============================================================
-- 9. cast_vote(p_item_id uuid) — SECURITY DEFINER
-- ============================================================

CREATE OR REPLACE FUNCTION cast_vote(p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_voter_id          uuid := auth.uid();
  v_min_days          int;
  v_daily_limit       int;
  v_jury_weight       int;
  v_voter             profiles%ROWTYPE;
  v_item              portfolio_items%ROWTYPE;
  v_owner             profiles%ROWTYPE;
  v_month_key         text := current_dhaka_month();
  v_today_dhaka       date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_votes_today       int;
  v_weight            int := 1;
  v_is_jury_firm      boolean := false;
BEGIN
  -- 1. Must be authenticated
  IF v_voter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  END IF;

  -- Load settings
  SELECT value::int INTO v_min_days   FROM platform_settings WHERE key = 'vote_min_account_days';
  SELECT value::int INTO v_daily_limit FROM platform_settings WHERE key = 'vote_daily_limit';
  SELECT value::int INTO v_jury_weight FROM platform_settings WHERE key = 'vote_jury_weight';
  v_min_days    := COALESCE(v_min_days, 3);
  v_daily_limit := COALESCE(v_daily_limit, 10);
  v_jury_weight := COALESCE(v_jury_weight, 5);

  -- 2. Load voter profile
  SELECT * INTO v_voter FROM profiles WHERE id = v_voter_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'profile_not_found');
  END IF;

  -- 3. Email verified
  IF NOT COALESCE(v_voter.email_verified, false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'email_not_verified');
  END IF;

  -- 4. Account age
  IF v_voter.created_at > now() - (v_min_days || ' days')::interval THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'account_too_new',
      'min_days', v_min_days);
  END IF;

  -- 5. Voter not suspended
  IF v_voter.suspended_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'voter_suspended');
  END IF;

  -- 6. Load item
  SELECT * INTO v_item FROM portfolio_items WHERE id = p_item_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'item_not_found');
  END IF;

  -- 7. Item must be visible
  IF COALESCE(v_item.is_hidden, false) OR COALESCE(v_item.is_moderated, false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'item_not_eligible');
  END IF;

  -- 8. Item not disqualified
  IF EXISTS (
    SELECT 1 FROM showcase_disqualifications
    WHERE target_id = p_item_id AND dq_type = 'item' AND active = true
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'item_disqualified');
  END IF;

  -- 9. Load owner
  SELECT * INTO v_owner FROM profiles WHERE id = v_item.profile_id;

  -- 10. Not own piece
  IF v_item.profile_id = v_voter_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'own_piece');
  END IF;

  -- 11. Owner not suspended
  IF v_owner.suspended_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'owner_suspended');
  END IF;

  -- 12. Owner not disqualified
  IF EXISTS (
    SELECT 1 FROM showcase_disqualifications
    WHERE target_id = v_item.profile_id AND dq_type = 'owner' AND active = true
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'owner_disqualified');
  END IF;

  -- 13. Daily vote limit
  SELECT COUNT(*) INTO v_votes_today
  FROM portfolio_votes
  WHERE voter_id = v_voter_id
    AND (cast_at AT TIME ZONE 'Asia/Dhaka')::date = v_today_dhaka;
    -- counts ALL casts today (including removed-and-revoted) per spec

  IF v_votes_today >= v_daily_limit THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'daily_limit_reached',
      'limit', v_daily_limit);
  END IF;

  -- 14. Already voted this month (live vote)
  IF EXISTS (
    SELECT 1 FROM portfolio_votes
    WHERE item_id = p_item_id
      AND voter_id = v_voter_id
      AND month_key = v_month_key
      AND voided = false
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_voted');
  END IF;

  -- ── WEIGHT COMPUTATION (server-side only) ──────────────────
  -- Verified firm gets jury weight
  IF EXISTS (
    SELECT 1 FROM firms
    WHERE profile_id = v_voter_id AND verification_status = 'verified'
  ) THEN
    v_weight := v_jury_weight;
    v_is_jury_firm := true;
  END IF;
  -- HOOK: add verified architect jury weight here (future phase)

  -- ── INSERT ────────────────────────────────────────────────
  INSERT INTO portfolio_votes (item_id, voter_id, weight, month_key)
  VALUES (p_item_id, v_voter_id, v_weight, v_month_key);

  RETURN jsonb_build_object(
    'ok',       true,
    'weight',   v_weight,
    'is_jury',  v_is_jury_firm,
    'month_key', v_month_key
  );
END;
$$;

GRANT EXECUTE ON FUNCTION cast_vote(uuid) TO authenticated;

-- ============================================================
-- 10. remove_vote(p_item_id uuid) — SECURITY DEFINER
-- ============================================================

CREATE OR REPLACE FUNCTION remove_vote(p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_voter_id  uuid := auth.uid();
  v_month_key text := current_dhaka_month();
  v_rows      int;
BEGIN
  IF v_voter_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  END IF;

  -- Only remove a live (non-voided) vote cast in the current month
  UPDATE portfolio_votes
  SET    voided = true,
         void_reason = 'voter_removed',
         void_by  = v_voter_id,
         void_at  = now()
  WHERE  item_id   = p_item_id
    AND  voter_id  = v_voter_id
    AND  month_key = v_month_key
    AND  voided    = false;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_active_vote');
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION remove_vote(uuid) TO authenticated;

-- ============================================================
-- 11. get_my_vote_status(p_item_ids uuid[]) — authenticated
-- ============================================================

CREATE OR REPLACE FUNCTION get_my_vote_status(p_item_ids uuid[])
RETURNS TABLE(item_id uuid, voted boolean)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT
    u.item_id,
    EXISTS (
      SELECT 1 FROM portfolio_votes pv
      WHERE pv.item_id   = u.item_id
        AND pv.voter_id  = auth.uid()
        AND pv.month_key = current_dhaka_month()
        AND pv.voided    = false
    ) AS voted
  FROM unnest(p_item_ids) AS u(item_id);
$$;

GRANT EXECUTE ON FUNCTION get_my_vote_status(uuid[]) TO authenticated;

-- ============================================================
-- 12. get_showcase_top(p_month, p_category, p_limit, p_offset)
-- ============================================================

CREATE OR REPLACE FUNCTION get_showcase_top(
  p_month    text    DEFAULT NULL,
  p_category text    DEFAULT NULL,
  p_limit    int     DEFAULT 12,
  p_offset   int     DEFAULT 0
)
RETURNS TABLE(
  item_id        uuid,
  title          text,
  category       text,
  thumb          text,
  owner_id       uuid,
  owner_name     text,
  owner_verified boolean,
  weighted_votes bigint,
  rank           bigint,
  first_vote_at  timestamptz
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  WITH base AS (
    SELECT
      pi.id              AS item_id,
      pi.title,
      pi.category,
      -- first thumb_path as cover
      COALESCE(pi.thumb_paths[1], pi.image_path) AS thumb,
      pi.profile_id      AS owner_id,
      pr.display_name    AS owner_name,
      COALESCE(pr.email_verified, false) AS owner_verified,
      COALESCE(SUM(pv.weight) FILTER (WHERE pv.voided = false), 0) AS weighted_votes,
      MIN(pv.cast_at)    AS first_vote_at
    FROM portfolio_items pi
    JOIN profiles pr ON pr.id = pi.profile_id
    LEFT JOIN portfolio_votes pv
      ON pv.item_id   = pi.id
      AND pv.month_key = COALESCE(p_month, current_dhaka_month())
      AND pv.voided    = false
    WHERE pi.is_hidden    = false
      AND pi.is_moderated = false
      AND pr.suspended_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM showcase_disqualifications sd
        WHERE sd.active = true
          AND sd.target_id IN (pi.id, pi.profile_id)
      )
      AND (p_category IS NULL OR pi.category = p_category)
    GROUP BY pi.id, pi.title, pi.category, pi.thumb_paths, pi.image_path,
             pi.profile_id, pr.display_name, pr.email_verified
  ),
  ranked AS (
    SELECT *,
      RANK() OVER (ORDER BY weighted_votes DESC, first_vote_at ASC NULLS LAST) AS rank
    FROM base
  )
  SELECT
    item_id, title, category, thumb,
    owner_id, owner_name, owner_verified,
    weighted_votes, rank, first_vote_at
  FROM ranked
  WHERE weighted_votes > 0 OR rank <= 20   -- show some pieces even with 0 votes at start of month
  ORDER BY rank
  LIMIT  LEAST(p_limit, 50)
  OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION get_showcase_top(text,text,int,int) TO anon, authenticated;

-- ============================================================
-- 13. get_showcase_rising(p_limit, p_offset)
-- ============================================================

CREATE OR REPLACE FUNCTION get_showcase_rising(
  p_limit  int DEFAULT 12,
  p_offset int DEFAULT 0
)
RETURNS TABLE(
  item_id           uuid,
  title             text,
  category          text,
  thumb             text,
  owner_id          uuid,
  owner_name        text,
  owner_verified    boolean,
  votes_7d          bigint,
  lifetime_votes    bigint,
  first_7d_vote_at  timestamptz
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  WITH top_n AS (
    -- exclude pieces already in current top-N
    SELECT item_id FROM (
      SELECT pv.item_id,
        COALESCE(SUM(pv.weight) FILTER (WHERE pv.voided = false), 0) AS wv
      FROM portfolio_votes pv
      WHERE pv.month_key = current_dhaka_month()
      GROUP BY pv.item_id
    ) sub
    ORDER BY wv DESC
    LIMIT (SELECT value::int FROM platform_settings WHERE key = 'vote_top_n')
  ),
  base AS (
    SELECT
      pi.id               AS item_id,
      pi.title,
      pi.category,
      COALESCE(pi.thumb_paths[1], pi.image_path) AS thumb,
      pi.profile_id       AS owner_id,
      pr.display_name     AS owner_name,
      COALESCE(pr.email_verified, false) AS owner_verified,
      COALESCE(SUM(pv7.weight)   FILTER (WHERE pv7.voided = false), 0) AS votes_7d,
      COALESCE(SUM(pvall.weight) FILTER (WHERE pvall.voided = false), 0) AS lifetime_votes,
      MIN(pv7.cast_at) AS first_7d_vote_at
    FROM portfolio_items pi
    JOIN profiles pr ON pr.id = pi.profile_id
    LEFT JOIN portfolio_votes pv7
      ON pv7.item_id = pi.id
      AND pv7.cast_at >= now() - interval '7 days'
      AND pv7.voided = false
    LEFT JOIN portfolio_votes pvall
      ON pvall.item_id = pi.id
      AND pvall.voided = false
    WHERE pi.is_hidden    = false
      AND pi.is_moderated = false
      AND pr.suspended_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM showcase_disqualifications sd
        WHERE sd.active = true
          AND sd.target_id IN (pi.id, pi.profile_id)
      )
      AND pi.id NOT IN (SELECT item_id FROM top_n)
    GROUP BY pi.id, pi.title, pi.category, pi.thumb_paths, pi.image_path,
             pi.profile_id, pr.display_name, pr.email_verified
    HAVING COALESCE(SUM(pvall.weight) FILTER (WHERE pvall.voided = false), 0)
           <= (SELECT value::int FROM platform_settings WHERE key = 'vote_top_n') * 2
  )
  SELECT
    item_id, title, category, thumb,
    owner_id, owner_name, owner_verified,
    votes_7d, lifetime_votes, first_7d_vote_at
  FROM base
  WHERE votes_7d > 0
  ORDER BY votes_7d DESC, first_7d_vote_at ASC NULLS LAST
  LIMIT  LEAST(p_limit, 50)
  OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION get_showcase_rising(int,int) TO anon, authenticated;

-- ============================================================
-- 14. get_showcase_hall(p_limit, p_offset)
-- ============================================================

CREATE OR REPLACE FUNCTION get_showcase_hall(
  p_limit  int DEFAULT 24,
  p_offset int DEFAULT 0
)
RETURNS TABLE(
  month_key      text,
  rank           int,
  weighted_votes int,
  item_id        uuid,
  snapshot_title text,
  snapshot_thumb text,
  owner_id       uuid,
  owner_name     text
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT
    mw.month_key,
    mw.rank,
    mw.weighted_votes,
    mw.item_id,
    mw.snapshot_title,
    mw.snapshot_thumb,
    mw.profile_id AS owner_id,
    pr.display_name AS owner_name
  FROM monthly_winners mw
  JOIN profiles pr ON pr.id = mw.profile_id
  ORDER BY mw.month_key DESC, mw.rank ASC
  LIMIT  LEAST(p_limit, 100)
  OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION get_showcase_hall(int,int) TO anon, authenticated;

-- ============================================================
-- 15. get_winner_badge(p_profile_id uuid) — for profile + card badges
-- Returns the most recent top-10 win for display
-- ============================================================

CREATE OR REPLACE FUNCTION get_winner_badge(p_profile_id uuid)
RETURNS TABLE(rank int, month_key text, snapshot_title text)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT rank, month_key, snapshot_title
  FROM monthly_winners
  WHERE profile_id = p_profile_id
    AND rank <= (SELECT value::int FROM platform_settings WHERE key = 'vote_top_n')
  ORDER BY month_key DESC
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION get_winner_badge(uuid) TO anon, authenticated;

-- ============================================================
-- 16. get_winner_badges_bulk(p_profile_ids uuid[]) — for Find Experts cards
-- ============================================================

CREATE OR REPLACE FUNCTION get_winner_badges_bulk(p_profile_ids uuid[])
RETURNS TABLE(profile_id uuid, rank int, month_key text)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT DISTINCT ON (mw.profile_id)
    mw.profile_id, mw.rank, mw.month_key
  FROM monthly_winners mw
  WHERE mw.profile_id = ANY(p_profile_ids)
    AND mw.rank <= (SELECT value::int FROM platform_settings WHERE key = 'vote_top_n')
  ORDER BY mw.profile_id, mw.month_key DESC;
$$;

GRANT EXECUTE ON FUNCTION get_winner_badges_bulk(uuid[]) TO anon, authenticated;

-- ============================================================
-- 17. ADMIN: admin_void_vote(p_vote_id, p_reason)
-- ============================================================

CREATE OR REPLACE FUNCTION admin_void_vote(
  p_vote_id uuid,
  p_reason  text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_admin_id   uuid := auth.uid();
  v_vote       portfolio_votes%ROWTYPE;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT * INTO v_vote FROM portfolio_votes WHERE id = p_vote_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vote not found'; END IF;
  IF v_vote.voided THEN RAISE EXCEPTION 'Vote already voided'; END IF;

  UPDATE portfolio_votes
  SET    voided      = true,
         void_reason = p_reason,
         void_by     = v_admin_id,
         void_at     = now()
  WHERE  id = p_vote_id;

  INSERT INTO audit_logs (admin_id, admin_name, action, target_id, details)
  SELECT v_admin_id, pr.display_name, 'vote_voided', p_vote_id::text,
         'item_id=' || v_vote.item_id || '; reason=' || p_reason
  FROM   profiles pr WHERE pr.id = v_admin_id;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_void_vote(uuid,text) TO authenticated;

-- ============================================================
-- 18. ADMIN: admin_disqualify(p_target_id, p_type, p_reason)
-- ============================================================

CREATE OR REPLACE FUNCTION admin_disqualify(
  p_target_id uuid,
  p_type      text,  -- 'item' | 'owner'
  p_reason    text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF p_type NOT IN ('item','owner') THEN RAISE EXCEPTION 'Invalid type'; END IF;

  INSERT INTO showcase_disqualifications (target_id, dq_type, reason, by_admin)
  VALUES (p_target_id, p_type, p_reason, v_admin_id)
  ON CONFLICT DO NOTHING;

  INSERT INTO audit_logs (admin_id, admin_name, action, target_id, details)
  SELECT v_admin_id, pr.display_name, 'showcase_disqualified',
         p_target_id::text, 'type=' || p_type || '; reason=' || p_reason
  FROM   profiles pr WHERE pr.id = v_admin_id;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_disqualify(uuid,text,text) TO authenticated;

-- ============================================================
-- 19. ADMIN: admin_reinstate(p_target_id, p_type, p_reason)
-- ============================================================

CREATE OR REPLACE FUNCTION admin_reinstate(
  p_target_id uuid,
  p_type      text,
  p_reason    text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Forbidden'; END IF;

  UPDATE showcase_disqualifications
  SET    active = false
  WHERE  target_id = p_target_id AND dq_type = p_type AND active = true;

  INSERT INTO audit_logs (admin_id, admin_name, action, target_id, details)
  SELECT v_admin_id, pr.display_name, 'showcase_reinstated',
         p_target_id::text, 'type=' || p_type || '; reason=' || p_reason
  FROM   profiles pr WHERE pr.id = v_admin_id;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_reinstate(uuid,text,text) TO authenticated;

-- ============================================================
-- 20. ADMIN: admin_get_suspicious_votes()
-- ============================================================

CREATE OR REPLACE FUNCTION admin_get_suspicious_votes()
RETURNS TABLE(
  pattern      text,
  item_id      uuid,
  owner_id     uuid,
  owner_name   text,
  vote_count   bigint,
  details      text
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  -- Pattern A: 5+ votes from accounts < 7 days old to same owner in last 7 days
  SELECT
    'new_account_cluster'::text AS pattern,
    pi.id   AS item_id,
    pi.profile_id AS owner_id,
    pr.display_name AS owner_name,
    COUNT(*) AS vote_count,
    'Votes from accounts <7 days old in last 7 days' AS details
  FROM portfolio_votes pv
  JOIN portfolio_items pi ON pi.id = pv.item_id
  JOIN profiles pr         ON pr.id = pi.profile_id
  JOIN profiles vr         ON vr.id = pv.voter_id
  WHERE pv.voided = false
    AND pv.cast_at >= now() - interval '7 days'
    AND vr.created_at >= now() - interval '7 days'
  GROUP BY pi.id, pi.profile_id, pr.display_name
  HAVING COUNT(*) >= 5

  UNION ALL

  -- Pattern B: >60% of item's total votes from same 3 accounts
  SELECT
    'concentrated_votes'::text,
    pv.item_id,
    pi.profile_id,
    pr.display_name,
    COUNT(*),
    'More than 60% votes from ≤3 accounts'
  FROM portfolio_votes pv
  JOIN portfolio_items pi ON pi.id = pv.item_id
  JOIN profiles pr ON pr.id = pi.profile_id
  WHERE pv.voided = false
  GROUP BY pv.item_id, pi.profile_id, pr.display_name, pv.voter_id
  HAVING COUNT(*) * 100 / NULLIF((
    SELECT COUNT(*) FROM portfolio_votes p2
    WHERE p2.item_id = pv.item_id AND p2.voided = false
  ), 0) > 60

  UNION ALL

  -- Pattern C: 5+ votes to same piece within 1 hour
  SELECT
    'vote_burst'::text,
    pv.item_id,
    pi.profile_id,
    pr.display_name,
    COUNT(*),
    'Vote burst: 5+ votes in 1 hour'
  FROM portfolio_votes pv
  JOIN portfolio_items pi ON pi.id = pv.item_id
  JOIN profiles pr ON pr.id = pi.profile_id
  WHERE pv.voided = false
  GROUP BY pv.item_id, pi.profile_id, pr.display_name,
           date_trunc('hour', pv.cast_at)
  HAVING COUNT(*) >= 5

  ORDER BY vote_count DESC;
$$;

GRANT EXECUTE ON FUNCTION admin_get_suspicious_votes() TO authenticated;

-- ============================================================
-- 21. ADMIN: admin_get_vote_history(p_item_id uuid)
-- ============================================================

CREATE OR REPLACE FUNCTION admin_get_vote_history(p_item_id uuid)
RETURNS TABLE(
  vote_id      uuid,
  voter_id     uuid,
  voter_name   text,
  voter_code   text,
  weight       int,
  cast_at      timestamptz,
  month_key    text,
  voided       boolean,
  void_reason  text,
  void_at      timestamptz
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT
    pv.id        AS vote_id,
    pv.voter_id,
    pr.display_name AS voter_name,
    pr.agent_code   AS voter_code,
    pv.weight,
    pv.cast_at,
    pv.month_key,
    pv.voided,
    pv.void_reason,
    pv.void_at
  FROM portfolio_votes pv
  JOIN profiles pr ON pr.id = pv.voter_id
  WHERE pv.item_id = p_item_id
  ORDER BY pv.cast_at DESC;
$$;

GRANT EXECUTE ON FUNCTION admin_get_vote_history(uuid) TO authenticated;

-- ============================================================
-- 22. close_month_showcase(p_month text) — called by pg_cron
-- Idempotent: safe to re-run; skips if winners already stored
-- ============================================================

CREATE OR REPLACE FUNCTION close_month_showcase(p_month text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_top_n   int;
  v_rec     RECORD;
BEGIN
  -- Idempotency guard
  IF EXISTS (SELECT 1 FROM monthly_winners WHERE month_key = p_month) THEN
    RAISE NOTICE 'close_month_showcase: % already closed', p_month;
    RETURN;
  END IF;

  SELECT value::int INTO v_top_n FROM platform_settings WHERE key = 'vote_top_n';
  v_top_n := COALESCE(v_top_n, 10);

  -- Insert top-N into monthly_winners
  WITH ranked AS (
    SELECT
      pi.id              AS item_id,
      pi.profile_id,
      COALESCE(pi.thumb_paths[1], pi.image_path) AS thumb,
      pi.title,
      COALESCE(SUM(pv.weight) FILTER (WHERE pv.voided = false), 0) AS wv,
      MIN(pv.cast_at)    AS first_vote_at,
      RANK() OVER (
        ORDER BY COALESCE(SUM(pv.weight) FILTER (WHERE pv.voided = false), 0) DESC,
                 MIN(pv.cast_at) ASC NULLS LAST
      ) AS rnk
    FROM portfolio_items pi
    JOIN profiles pr ON pr.id = pi.profile_id
    LEFT JOIN portfolio_votes pv
      ON pv.item_id   = pi.id
      AND pv.month_key = p_month
      AND pv.voided    = false
    WHERE pi.is_hidden    = false
      AND pi.is_moderated = false
      AND pr.suspended_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM showcase_disqualifications sd
        WHERE sd.active = true AND sd.target_id IN (pi.id, pi.profile_id)
      )
    GROUP BY pi.id, pi.title, pi.profile_id, pi.thumb_paths, pi.image_path
    HAVING COALESCE(SUM(pv.weight) FILTER (WHERE pv.voided = false), 0) > 0
  )
  INSERT INTO monthly_winners
    (item_id, profile_id, month_key, rank, weighted_votes, snapshot_title, snapshot_thumb)
  SELECT item_id, profile_id, p_month, rnk, wv, title, thumb
  FROM   ranked
  WHERE  rnk <= v_top_n
  ON CONFLICT (month_key, rank) DO NOTHING;

  -- Notify each winner
  FOR v_rec IN
    SELECT mw.profile_id, mw.rank, mw.snapshot_title
    FROM monthly_winners mw
    WHERE mw.month_key = p_month
    ORDER BY mw.rank
  LOOP
    INSERT INTO notifications (user_id, message, link)
    VALUES (
      v_rec.profile_id,
      '🏆 Your piece "' || v_rec.snapshot_title || '" ranked #' || v_rec.rank
        || ' in Showcase for ' || p_month || '!',
      '/showcase#hall'
    );
  END LOOP;

  RAISE NOTICE 'close_month_showcase: closed % successfully', p_month;
END;
$$;

GRANT EXECUTE ON FUNCTION close_month_showcase(text) TO service_role;

-- ============================================================
-- 23. pg_cron schedule (runs at 00:05 Dhaka = 18:05 UTC on 1st of month)
-- Only runs if cron extension exists. Skip silently if not.
-- ============================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'
  ) THEN
    PERFORM cron.schedule(
      'close_showcase_monthly',
      '5 18 1 * *',
      $cron$SELECT close_month_showcase(
          to_char(
            (now() AT TIME ZONE 'Asia/Dhaka') - interval '1 day',
            'YYYY-MM'
          )
        );$cron$
    );
    RAISE NOTICE 'pg_cron job scheduled: close_showcase_monthly';
  ELSE
    RAISE NOTICE 'pg_cron not installed — schedule close_showcase_monthly manually';
  END IF;
END $$;

-- ============================================================
-- 24. CHECK QUERY — verify everything was created
-- ============================================================

SELECT
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_name = 'portfolio_items'
     AND column_name IN ('is_hidden','is_moderated'))               AS "pi_new_cols (expect 2)",

  (SELECT COUNT(*) FROM information_schema.tables
   WHERE table_name IN (
     'platform_settings','portfolio_votes',
     'monthly_winners','showcase_disqualifications'
   ))                                                                AS "new_tables (expect 4)",

  (SELECT COUNT(*) FROM platform_settings
   WHERE key IN ('vote_min_account_days','vote_daily_limit',
                 'vote_jury_weight','vote_top_n'))                   AS "settings_rows (expect 4)",

  (SELECT COUNT(*) FROM information_schema.routines
   WHERE routine_name IN (
     'cast_vote','remove_vote','get_showcase_top','get_showcase_rising',
     'get_showcase_hall','get_showcase_settings','get_my_vote_status',
     'get_winner_badge','get_winner_badges_bulk',
     'admin_void_vote','admin_disqualify','admin_reinstate',
     'admin_get_suspicious_votes','admin_get_vote_history',
     'close_month_showcase','current_dhaka_month'
   ))                                                                AS "functions (expect 16)",

  (SELECT COUNT(*) FROM pg_indexes
   WHERE tablename = 'portfolio_votes')                              AS "pv_indexes (expect 5)",

  (SELECT COUNT(*) FROM pg_policies
   WHERE tablename = 'portfolio_votes'
     AND cmd IN ('INSERT','UPDATE','DELETE'))                        AS "pv_block_policies (expect 3)";
