-- ============================================================
-- FIX: Reversed / self-sent "sent an offer on ..." notification
--      + Ensure notifications.type has a default so inserts never fail
-- Run this in Supabase SQL Editor -> paste -> Run
-- ============================================================

-- 0. Ensure notifications.type has a default value if the column exists and is NOT NULL
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'type'
  ) THEN
    ALTER TABLE public.notifications ALTER COLUMN type SET DEFAULT 'info';
  END IF;
END;
$$;

-- 1. Drop any existing trigger on public.offers that inserts "sent an offer on" notifications
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT t.tgname
    FROM pg_trigger t
    JOIN pg_proc p ON t.tgfoid = p.oid
    JOIN pg_class c ON t.tgrelid = c.oid
    JOIN pg_namespace n ON c.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND c.relname = 'offers'
      AND NOT t.tgisinternal
      AND pg_get_functiondef(p.oid) ILIKE '%sent an offer%'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.offers', r.tgname);
  END LOOP;
END;
$$;

-- 2. Create clean replacement trigger:
--    - Skips direct/in-chat projects (the chat UI already notifies the exact recipient)
--    - For public projects, notifies ONLY the project owner (never the offer sender)
CREATE OR REPLACE FUNCTION public.notify_project_owner_on_offer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_proj record;
  v_agent_name text;
BEGIN
  SELECT id, owner_id, title, status, is_direct
  INTO v_proj
  FROM public.projects
  WHERE id = NEW.project_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- In-chat / direct offers handle their own notification to the other participant
  IF coalesce(v_proj.is_direct, false) = true OR v_proj.status = 'direct' THEN
    RETURN NEW;
  END IF;

  -- Never notify the sender themselves
  IF v_proj.owner_id IS NULL OR v_proj.owner_id = NEW.agent_id THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(display_name, 'An architect')
  INTO v_agent_name
  FROM public.profiles
  WHERE id = NEW.agent_id;

  INSERT INTO public.notifications (user_id, type, message, link)
  VALUES (
    v_proj.owner_id,
    'offer',
    coalesce(v_agent_name, 'An architect') || ' sent an offer on "' || coalesce(v_proj.title, 'your project') || '"',
    '/projects/' || v_proj.id::text
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_project_owner_on_offer ON public.offers;
CREATE TRIGGER trg_notify_project_owner_on_offer
  AFTER INSERT ON public.offers
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_project_owner_on_offer();
