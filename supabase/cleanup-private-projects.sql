-- ============================================================
-- Fresh Start: Clean up all private in-chat projects & deals
-- Run this in your Supabase SQL Editor: paste and click Run
-- ============================================================

DO $$
DECLARE
  v_proj_ids uuid[];
BEGIN
  -- 1. Identify all private projects created in chat messages
  SELECT array_agg(id) INTO v_proj_ids
  FROM projects
  WHERE description LIKE 'Project created in chat with%'
     OR status = 'direct';

  IF v_proj_ids IS NOT NULL AND array_length(v_proj_ids, 1) > 0 THEN
    -- 2. Clear threads pointing to these private projects
    UPDATE threads
    SET project_id = NULL
    WHERE project_id = ANY(v_proj_ids);

    -- 3. Delete deals & ratings for these private projects
    DELETE FROM ratings
    WHERE deal_id IN (SELECT id FROM deals WHERE project_id = ANY(v_proj_ids));

    DELETE FROM deals
    WHERE project_id = ANY(v_proj_ids);

    -- 4. Delete offers for these private projects
    DELETE FROM offers
    WHERE project_id = ANY(v_proj_ids);

    -- 5. Delete project files
    DELETE FROM project_files
    WHERE project_id = ANY(v_proj_ids);

    -- 6. Delete chat messages referencing these private projects
    DELETE FROM messages
    WHERE project_id = ANY(v_proj_ids);

    -- 7. Delete the private projects themselves
    DELETE FROM projects
    WHERE id = ANY(v_proj_ids);

    RAISE NOTICE 'Successfully removed private in-chat projects and related records.';
  END IF;

  -- 8. Clean up any remaining offer/deal chat messages for a clean fresh start
  DELETE FROM messages
  WHERE content LIKE '💼 Created new project offer:%'
     OR content LIKE '🎉 Accepted the offer for%'
     OR content LIKE '❌ %declined the offer for%'
     OR content LIKE '💼 %updated the offer:%';

  -- 9. Clean up any notifications about offers
  DELETE FROM notifications
  WHERE message LIKE '💼 %'
     OR message LIKE '🎉 %accepted the offer%'
     OR message LIKE '❌ %declined the offer%';

  -- 10. Clear any dangling thread pointers to deleted projects
  UPDATE threads
  SET project_id = NULL
  WHERE project_id IS NOT NULL
    AND project_id NOT IN (SELECT id FROM projects);

  -- 11. Remove any orphan messages pointing to deleted projects
  DELETE FROM messages
  WHERE project_id IS NOT NULL
    AND project_id NOT IN (SELECT id FROM projects);

  RAISE NOTICE 'Fresh start complete: all in-chat private projects, deals, and cards removed.';
END $$;
