-- ============================================================
-- Reset all portfolio votes to zero
-- Run in Supabase SQL Editor → click "Run"
-- ============================================================

-- 1. Delete every vote row
DELETE FROM portfolio_votes;

-- 2. Reset cached vote counts on portfolio_items (if column exists)
UPDATE portfolio_items
SET vote_count = 0
WHERE vote_count IS NOT NULL AND vote_count <> 0;

-- Confirm
SELECT COUNT(*) AS remaining_votes FROM portfolio_votes;
