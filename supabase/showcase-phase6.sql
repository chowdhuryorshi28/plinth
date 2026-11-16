-- ============================================================
-- Plinth Showcase Voting System — Phase 6 Migration
-- University Filter & Talent Radar Helpers
-- Safe to re-run: all statements use IF NOT EXISTS / OR REPLACE
-- ============================================================

-- ── 1. HELPER: get most recent institution for a profile ───
CREATE OR REPLACE FUNCTION get_profile_university(p_profile_id uuid)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT institution
  FROM profile_education
  WHERE profile_id = p_profile_id
    AND institution IS NOT NULL
    AND trim(institution) != ''
  ORDER BY
    is_current DESC,
    end_year DESC NULLS FIRST,
    start_year DESC NULLS LAST
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION get_profile_university(uuid) TO anon, authenticated;

-- ── 2. List distinct universities with portfolio pieces ─────
CREATE OR REPLACE FUNCTION get_showcase_universities()
RETURNS TABLE(university text, expert_count bigint)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  WITH recent_edu AS (
    SELECT DISTINCT ON (pe.profile_id)
      pe.profile_id,
      trim(pe.institution) AS institution
    FROM profile_education pe
    JOIN profiles pr ON pr.id = pe.profile_id
    WHERE pr.suspended_at IS NULL
      AND pe.institution IS NOT NULL
      AND trim(pe.institution) != ''
    ORDER BY
      pe.profile_id,
      pe.is_current DESC,
      pe.end_year DESC NULLS FIRST,
      pe.start_year DESC NULLS LAST
  )
  SELECT
    re.institution AS university,
    COUNT(DISTINCT re.profile_id) AS expert_count
  FROM recent_edu re
  JOIN portfolio_items pi ON pi.profile_id = re.profile_id
  WHERE pi.is_hidden = false
    AND pi.is_moderated = false
  GROUP BY re.institution
  ORDER BY expert_count DESC, university ASC;
$$;

GRANT EXECUTE ON FUNCTION get_showcase_universities() TO anon, authenticated;

-- ── 3. Showcase pieces filtered by university ───────────────
CREATE OR REPLACE FUNCTION get_showcase_by_university(
  p_university text,
  p_month      text DEFAULT NULL,
  p_limit      int  DEFAULT 12,
  p_offset     int  DEFAULT 0
)
RETURNS TABLE(
  item_id        uuid,
  title          text,
  category       text,
  thumb          text,
  owner_id       uuid,
  owner_name     text,
  owner_verified boolean,
  university     text,
  weighted_votes bigint,
  rank           bigint,
  first_vote_at  timestamptz
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  WITH recent_edu AS (
    SELECT DISTINCT ON (pe.profile_id)
      pe.profile_id,
      trim(pe.institution) AS institution
    FROM profile_education pe
    ORDER BY
      pe.profile_id,
      pe.is_current DESC,
      pe.end_year DESC NULLS FIRST,
      pe.start_year DESC NULLS LAST
  ),
  base AS (
    SELECT
      pi.id              AS item_id,
      pi.title,
      pi.category,
      COALESCE(pi.thumb_paths[1], pi.image_path) AS thumb,
      pi.profile_id      AS owner_id,
      pr.display_name    AS owner_name,
      COALESCE(pr.email_verified, false) AS owner_verified,
      edu.institution    AS university,
      COALESCE(SUM(pv.weight) FILTER (WHERE pv.voided = false), 0) AS weighted_votes,
      MIN(pv.cast_at)    AS first_vote_at
    FROM portfolio_items pi
    JOIN profiles pr ON pr.id = pi.profile_id
    JOIN recent_edu edu ON edu.profile_id = pi.profile_id
    LEFT JOIN portfolio_votes pv
      ON pv.item_id   = pi.id
      AND pv.month_key = COALESCE(p_month, current_dhaka_month())
      AND pv.voided    = false
    WHERE pi.is_hidden    = false
      AND pi.is_moderated = false
      AND pr.suspended_at IS NULL
      AND (p_university IS NULL OR edu.institution ILIKE '%' || p_university || '%')
      AND NOT EXISTS (
        SELECT 1 FROM showcase_disqualifications sd
        WHERE sd.active = true
          AND sd.target_id IN (pi.id, pi.profile_id)
      )
    GROUP BY pi.id, pi.title, pi.category, pi.thumb_paths, pi.image_path,
             pi.profile_id, pr.display_name, pr.email_verified, edu.institution
  ),
  ranked AS (
    SELECT *,
      RANK() OVER (ORDER BY weighted_votes DESC, first_vote_at ASC NULLS LAST) AS rank
    FROM base
  )
  SELECT
    item_id, title, category, thumb,
    owner_id, owner_name, owner_verified, university,
    weighted_votes, rank, first_vote_at
  FROM ranked
  ORDER BY rank
  LIMIT  LEAST(p_limit, 50)
  OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION get_showcase_by_university(text,text,int,int) TO anon, authenticated;

-- ── 4. Talent Radar: Winners query with university & profile info ───
CREATE OR REPLACE FUNCTION get_talent_radar_winners(
  p_month      text DEFAULT NULL,
  p_university text DEFAULT NULL,
  p_limit      int  DEFAULT 50
)
RETURNS TABLE(
  winner_id       uuid,
  month_key       text,
  rank            int,
  weighted_votes  int,
  item_id         uuid,
  snapshot_title  text,
  snapshot_thumb  text,
  owner_id        uuid,
  owner_name      text,
  avatar_url      text,
  specialty       text,
  university      text,
  completed_count int,
  rating_avg      numeric
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  WITH recent_edu AS (
    SELECT DISTINCT ON (pe.profile_id)
      pe.profile_id,
      trim(pe.institution) AS institution
    FROM profile_education pe
    ORDER BY
      pe.profile_id,
      pe.is_current DESC,
      pe.end_year DESC NULLS FIRST,
      pe.start_year DESC NULLS LAST
  )
  SELECT
    mw.id AS winner_id,
    mw.month_key,
    mw.rank,
    mw.weighted_votes,
    mw.item_id,
    mw.snapshot_title,
    mw.snapshot_thumb,
    mw.profile_id AS owner_id,
    pr.display_name AS owner_name,
    pr.avatar_url,
    pr.specialty,
    edu.institution AS university,
    pr.completed_count,
    CASE
      WHEN pr.rating_count > 0 THEN ROUND((pr.rating_sum::numeric / pr.rating_count::numeric), 1)
      ELSE NULL
    END AS rating_avg
  FROM monthly_winners mw
  JOIN profiles pr ON pr.id = mw.profile_id
  LEFT JOIN recent_edu edu ON edu.profile_id = mw.profile_id
  WHERE (p_month IS NULL OR mw.month_key = p_month)
    AND (p_university IS NULL OR edu.institution ILIKE '%' || p_university || '%')
    AND pr.suspended_at IS NULL
  ORDER BY mw.month_key DESC, mw.rank ASC
  LIMIT p_limit;
$$;

GRANT EXECUTE ON FUNCTION get_talent_radar_winners(text,text,int) TO authenticated;

-- ── 5. CHECK QUERY ──────────────────────────────────────────
SELECT
  (SELECT COUNT(*) FROM information_schema.routines
   WHERE routine_name IN (
     'get_profile_university',
     'get_showcase_universities',
     'get_showcase_by_university',
     'get_talent_radar_winners'
   )) AS "new_functions (expect 4)";
