-- ============================================================
-- Plinth Skill Ratings & Featured Portfolio Migration
-- Run this once in your Supabase project: SQL Editor -> New query -> Paste -> Run
-- ============================================================

-- 1. profiles.featured_portfolio_id
alter table profiles
  add column if not exists featured_portfolio_id uuid
  references portfolio_items(id) on delete set null;

-- 2. skill_catalog table
create table if not exists skill_catalog (
  name text primary key,
  kind text not null check (kind in ('skill', 'tool'))
);

alter table skill_catalog enable row level security;
grant select on table skill_catalog to anon, authenticated;
grant all on table skill_catalog to service_role;

drop policy if exists "Skill catalog is readable by everyone" on skill_catalog;
create policy "Skill catalog is readable by everyone"
  on skill_catalog for select using (true);

-- Seed catalog
insert into skill_catalog (name, kind) values
  ('AutoCAD', 'tool'),
  ('SketchUp', 'tool'),
  ('Rhino', 'tool'),
  ('Revit', 'tool'),
  ('D5 Render', 'tool'),
  ('Lumion', 'tool'),
  ('V-Ray', 'tool'),
  ('Photoshop', 'tool'),
  ('Illustrator', 'tool'),
  ('InDesign', 'tool'),
  ('QGIS', 'tool'),
  ('3D Rendering', 'skill'),
  ('3D Modeling', 'skill'),
  ('CAD Drafting', 'skill'),
  ('Visualization', 'skill'),
  ('Presentation', 'skill'),
  ('Model Making', 'skill'),
  ('Site Analysis', 'skill'),
  ('Research', 'skill'),
  ('Architectural Design', 'skill'),
  ('Interior Design', 'skill'),
  ('Landscape', 'skill'),
  ('Urban Design', 'skill')
on conflict (name) do update set kind = excluded.kind;

-- 3. rating_skills table
create table if not exists rating_skills (
  id uuid primary key default gen_random_uuid(),
  rating_id uuid not null references ratings(id) on delete cascade,
  skill text not null references skill_catalog(name) on update cascade on delete restrict,
  score smallint not null check (score between 1 and 5),
  created_at timestamptz default now(),
  unique (rating_id, skill)
);

alter table rating_skills enable row level security;
grant select on table rating_skills to anon, authenticated;
grant insert, update, delete on table rating_skills to authenticated, service_role;
grant all on table rating_skills to service_role;

drop policy if exists "Rating skills are viewable by everyone" on rating_skills;
create policy "Rating skills are viewable by everyone"
  on rating_skills for select using (true);

-- 4. Aggregates View: expert_skill_scores
-- Matches existing ratings table logic: excludes hidden or removed ratings (hidden = false or null)
-- Note: Must drop first with cascade if modifying column definitions of an existing view in Postgres
drop function if exists get_experts_skill_scores(uuid[]);
drop view if exists expert_skill_scores cascade;

create view expert_skill_scores as
select
  r.ratee_id as expert_id,
  rs.skill,
  sc.kind,
  round(avg(rs.score)::numeric, 1) as avg_score,
  count(rs.id)::int as rating_count
from rating_skills rs
join ratings r on r.id = rs.rating_id
join skill_catalog sc on sc.name = rs.skill
where coalesce(r.hidden, false) = false
group by r.ratee_id, rs.skill, sc.kind;

grant select on expert_skill_scores to anon, authenticated;

-- Helper RPC to fetch skill scores for a list of expert IDs in one query
create or replace function get_experts_skill_scores(expert_ids uuid[])
returns table (
  expert_id uuid,
  skill text,
  kind text,
  avg_score numeric,
  rating_count int
) language sql stable security definer set search_path = public as $$
  select expert_id, skill, kind, avg_score, rating_count
  from expert_skill_scores
  where expert_id = any(expert_ids)
  order by avg_score desc, rating_count desc;
$$;

grant execute on function get_experts_skill_scores(uuid[]) to anon, authenticated;

-- 5. RPC: submit_deal_rating
-- SECURITY DEFINER with fixed search_path = public
-- Verifies: caller is deal owner, deal is completed, no rating exists yet,
-- at most 5 skills, all skills exist in catalog, all scores 1..5.
-- Inserts rating and skill ratings in one transaction, updating profile rating_sum & count.
create or replace function submit_deal_rating(
  p_deal_id uuid,
  p_stars smallint,
  p_comment text default '',
  p_skills jsonb default '[]'::jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_deal record;
  v_caller_id uuid;
  v_rating_id uuid;
  v_skill_item jsonb;
  v_skill_name text;
  v_skill_score smallint;
  v_skills_count int;
begin
  v_caller_id := auth.uid();
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_stars < 1 or p_stars > 5 then
    raise exception 'Stars must be between 1 and 5';
  end if;

  select id, owner_id, helper_id, status into v_deal
  from deals
  where id = p_deal_id;

  if v_deal.id is null then
    raise exception 'Deal not found';
  end if;

  if v_deal.owner_id != v_caller_id then
    raise exception 'Only the deal owner can submit a rating';
  end if;

  if v_deal.status != 'completed' then
    raise exception 'Deal is not completed';
  end if;

  if exists (select 1 from ratings where deal_id = p_deal_id) then
    raise exception 'This deal has already been rated';
  end if;

  v_skills_count := jsonb_array_length(coalesce(p_skills, '[]'::jsonb));
  if v_skills_count > 5 then
    raise exception 'At most 5 skills can be rated';
  end if;

  -- Validate each skill item
  for v_skill_item in select * from jsonb_array_elements(coalesce(p_skills, '[]'::jsonb))
  loop
    v_skill_name := v_skill_item->>'skill';
    v_skill_score := (v_skill_item->>'score')::smallint;

    if v_skill_name is null or not exists (select 1 from skill_catalog where name = v_skill_name) then
      raise exception 'Skill "%" is not in the skill catalog', v_skill_name;
    end if;

    if v_skill_score is null or v_skill_score < 1 or v_skill_score > 5 then
      raise exception 'Score for "%" must be between 1 and 5', v_skill_name;
    end if;
  end loop;

  -- 1. Insert the main rating row (keeps existing notification & review triggers working)
  insert into ratings (deal_id, rater_id, ratee_id, stars, comment, created_at)
  values (v_deal.id, v_caller_id, v_deal.helper_id, p_stars, coalesce(trim(p_comment), ''), now())
  returning id into v_rating_id;

  -- 2. Update profile rating aggregates
  update profiles
  set
    rating_sum = coalesce(rating_sum, 0) + p_stars,
    rating_count = coalesce(rating_count, 0) + 1
  where id = v_deal.helper_id;

  -- 3. Insert skill ratings
  for v_skill_item in select * from jsonb_array_elements(coalesce(p_skills, '[]'::jsonb))
  loop
    insert into rating_skills (rating_id, skill, score)
    values (
      v_rating_id,
      v_skill_item->>'skill',
      (v_skill_item->>'score')::smallint
    )
    on conflict (rating_id, skill) do nothing;
  end loop;

  return v_rating_id;
end;
$$;

grant execute on function submit_deal_rating(uuid, smallint, text, jsonb) to authenticated;
