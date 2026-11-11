-- ============================================================
-- Plinth Firm Accounts Migration (Version 1)
-- Run this in your Supabase project: SQL Editor -> New query -> Paste -> Run
-- ============================================================

-- 1. Add account_type to profiles if not present
alter table profiles
  add column if not exists account_type text default 'student';

-- Safely backfill existing profile rows:
-- If agent_code exists and is not null/empty, set to 'student', otherwise 'client'
update profiles
set account_type = case
  when agent_code is not null and agent_code != '' then 'student'
  else 'client'
end
where account_type is null or account_type = '';

-- Reset any profile that had verification_status erroneously set to pending without an NID submission
update profiles
set verification_status = 'unverified'
where verification_status = 'pending'
  and id not in (select user_id from profile_verifications);

-- 2. Create the firms table
create table if not exists firms (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique not null references profiles(id) on delete cascade,
  company_name text not null,
  company_type text not null,
  district text not null,
  website text default '',
  company_email text not null,
  contact_person_name text not null,
  contact_person_role text not null,
  year_founded integer,
  description text default '',
  verification_status text not null default 'pending', -- 'pending' | 'verified' | 'rejected'
  verified_at timestamptz,
  verified_by uuid references profiles(id),
  rejection_reason text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Ensure index for fast profile lookups
create index if not exists idx_firms_profile_id on firms(profile_id);
create index if not exists idx_firms_status on firms(verification_status);

-- Grant table permissions to authenticated, anon and service_role
grant all on table firms to authenticated, service_role;
grant select on table firms to anon;

-- 3. Ensure audit_logs table exists for administrative auditing
create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references auth.users(id),
  admin_name text,
  action text not null,
  target_id text,
  details text,
  created_at timestamptz default now()
);

grant all on table audit_logs to authenticated, service_role;

alter table audit_logs enable row level security;

drop policy if exists "Admins can view audit logs" on audit_logs;
create policy "Admins can view audit logs"
  on audit_logs for select
  using (
    (auth.jwt()->>'email' in ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com'))
    or exists (
      select 1 from profiles where id = auth.uid() and (
        display_name ilike '%admin%' or agent_code ilike 'AG-ADMIN%'
      )
    )
    or (current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role')
  );

-- 4. Enable Row Level Security on firms
alter table firms enable row level security;

-- Public can read verified firms (display fields only)
drop policy if exists "Public can read verified firms" on firms;
create policy "Public can read verified firms"
  on firms for select
  using (verification_status = 'verified');

-- Firm users can read their own firm row (even if pending/rejected)
drop policy if exists "Firms can view own firm row" on firms;
create policy "Firms can view own firm row"
  on firms for select
  using (auth.uid() = profile_id);

-- Firm users can insert their own firm row
drop policy if exists "Firms can insert own firm row" on firms;
create policy "Firms can insert own firm row"
  on firms for insert
  with check (auth.uid() = profile_id);

-- Firm users can update their own firm row
drop policy if exists "Firms can update own firm row" on firms;
create policy "Firms can update own firm row"
  on firms for update
  using (auth.uid() = profile_id)
  with check (auth.uid() = profile_id);

-- Admins can view all firms
drop policy if exists "Admins can view all firms" on firms;
create policy "Admins can view all firms"
  on firms for select
  using (
    (auth.jwt()->>'email' in ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com'))
    or exists (
      select 1 from profiles where id = auth.uid() and (
        display_name ilike '%admin%' or agent_code ilike 'AG-ADMIN%'
      )
    )
    or (current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role')
  );

-- Admins can update all firms
drop policy if exists "Admins can update all firms" on firms;
create policy "Admins can update all firms"
  on firms for update
  using (
    (auth.jwt()->>'email' in ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com'))
    or exists (
      select 1 from profiles where id = auth.uid() and (
        display_name ilike '%admin%' or agent_code ilike 'AG-ADMIN%'
      )
    )
    or (current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role')
  );

-- 5. Trigger: Disallow non-admins from changing verification fields
create or replace function enforce_firm_verification_protection()
returns trigger language plpgsql security definer as $$
declare
  is_admin_user boolean;
begin
  -- Check if user is an admin or service role
  is_admin_user := coalesce(
    (auth.jwt()->>'email' in ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com'))
    or exists (
      select 1 from profiles where id = auth.uid() and (
        display_name ilike '%admin%' or agent_code ilike 'AG-ADMIN%'
      )
    )
    or (current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role'),
    false
  );

  -- If not admin, do not allow modifying verification fields
  if not is_admin_user then
    if (NEW.verification_status is distinct from OLD.verification_status) or
       (NEW.verified_at is distinct from OLD.verified_at) or
       (NEW.verified_by is distinct from OLD.verified_by) or
       (NEW.rejection_reason is distinct from OLD.rejection_reason) then
      raise exception 'Only administrators can modify firm verification status or review details.';
    end if;
  end if;

  NEW.updated_at := now();
  return NEW;
end;
$$;

drop trigger if exists trg_enforce_firm_verification_protection on firms;
create trigger trg_enforce_firm_verification_protection
  before update on firms
  for each row
  execute function enforce_firm_verification_protection();

-- 6. Enforce unverified firm restrictions in database:
-- Block posting projects by unverified firms
create or replace function check_firm_project_posting_allowed()
returns trigger language plpgsql security definer as $$
declare
  v_account_type text;
  v_firm_status text;
begin
  select account_type into v_account_type from profiles where id = NEW.owner_id;
  if v_account_type = 'firm' then
    select verification_status into v_firm_status from firms where profile_id = NEW.owner_id;
    if coalesce(v_firm_status, '') != 'verified' then
      raise exception 'Your firm account is pending verification. Unverified firms cannot post projects.';
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_check_firm_project_posting on projects;
create trigger trg_check_firm_project_posting
  before insert on projects
  for each row
  execute function check_firm_project_posting_allowed();

-- 7. Helper RPC: Admin list firms
create or replace function admin_list_firms(p_status text default null)
returns table (
  id uuid,
  profile_id uuid,
  company_name text,
  company_type text,
  district text,
  website text,
  company_email text,
  contact_person_name text,
  contact_person_role text,
  year_founded integer,
  description text,
  verification_status text,
  verified_at timestamptz,
  rejection_reason text,
  created_at timestamptz,
  display_name text,
  avatar_url text
) language plpgsql security definer as $$
begin
  return query
  select
    f.id,
    f.profile_id,
    f.company_name,
    f.company_type,
    f.district,
    f.website,
    f.company_email,
    f.contact_person_name,
    f.contact_person_role,
    f.year_founded,
    f.description,
    f.verification_status,
    f.verified_at,
    f.rejection_reason,
    f.created_at,
    p.display_name,
    p.avatar_url
  from firms f
  join profiles p on p.id = f.profile_id
  where (p_status is null or f.verification_status = p_status)
  order by
    case when f.verification_status = 'pending' then 0 else 1 end,
    f.created_at desc;
end;
$$;

-- 8. Helper RPC: Admin review firm
create or replace function admin_review_firm(
  p_firm_id uuid,
  p_approve boolean,
  p_reason text default null
) returns void language plpgsql security definer as $$
declare
  v_profile_id uuid;
  v_company_name text;
  v_admin_name text;
begin
  -- Validate admin caller
  if not coalesce(
    (auth.jwt()->>'email' in ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com'))
    or exists (
      select 1 from profiles where id = auth.uid() and (
        display_name ilike '%admin%' or agent_code ilike 'AG-ADMIN%'
      )
    )
    or (current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role'),
    false
  ) then
    raise exception 'Unauthorized: Admin privileges required.';
  end if;

  select profile_id, company_name into v_profile_id, v_company_name
  from firms where id = p_firm_id;

  if v_profile_id is null then
    raise exception 'Firm record not found.';
  end if;

  select display_name into v_admin_name from profiles where id = auth.uid();
  if v_admin_name is null then
    v_admin_name := 'Admin';
  end if;

  if p_approve then
    update firms
    set
      verification_status = 'verified',
      verified_at = now(),
      verified_by = auth.uid(),
      rejection_reason = null
    where id = p_firm_id;

    -- Also mirror status to profile
    update profiles
    set
      verification_status = 'verified',
      verified_at = now()
    where id = v_profile_id;

    -- Also approve any pending profile_verifications document
    update profile_verifications
    set
      status = 'verified',
      rejection_reason = null,
      reviewed_at = now(),
      reviewed_by = auth.uid()
    where user_id = v_profile_id;

    -- Audit log
    insert into audit_logs (admin_id, admin_name, action, target_id, details)
    values (
      auth.uid(),
      v_admin_name,
      'firm_verified',
      p_firm_id::text,
      'Verified firm: ' || coalesce(v_company_name, '')
    );

    -- Notification
    insert into notifications (user_id, message, link)
    values (
      v_profile_id,
      'Congratulations! Your firm account (' || coalesce(v_company_name, '') || ') has been verified. You now have full access.',
      '/profile'
    );
  else
    if p_reason is null or trim(p_reason) = '' then
      raise exception 'A rejection reason is required.';
    end if;

    update firms
    set
      verification_status = 'rejected',
      verified_at = now(),
      verified_by = auth.uid(),
      rejection_reason = trim(p_reason)
    where id = p_firm_id;

    -- Also mirror status to profile
    update profiles
    set
      verification_status = 'rejected',
      verification_rejection_reason = trim(p_reason)
    where id = v_profile_id;

    -- Audit log
    insert into audit_logs (admin_id, admin_name, action, target_id, details)
    values (
      auth.uid(),
      v_admin_name,
      'firm_rejected',
      p_firm_id::text,
      'Rejected firm ' || coalesce(v_company_name, '') || '. Reason: ' || trim(p_reason)
    );

    -- Notification
    insert into notifications (user_id, message, link)
    values (
      v_profile_id,
      'Your firm verification was not approved: ' || trim(p_reason) || '. Please update your company profile.',
      '/profile'
    );
  end if;
end;
$$;

-- 9. Helper RPC: Notify admins and the firm when a firm verification is requested
create or replace function notify_firm_verification_request(
  p_firm_name text,
  p_firm_user_id uuid
) returns void language plpgsql security definer as $$
declare
  r record;
begin
  -- 1. Notify all admin users
  for r in
    select id from auth.users
    where email in ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
       or raw_user_meta_data->>'role' = 'admin'
    union
    select id from profiles
    where display_name ilike '%admin%' or agent_code ilike 'AG-ADMIN%'
  loop
    insert into notifications (user_id, message, link)
    values (
      r.id,
      'New firm verification request: "' || p_firm_name || '" submitted their company profile for review.',
      '/admin/firms'
    );
  end loop;

  -- 2. Notify the firm itself
  insert into notifications (user_id, message, link)
  values (
    p_firm_user_id,
    'Your firm account ("' || p_firm_name || '") has been submitted for review. Admin will inspect your details.',
    '/profile'
  );
end;
$$;

grant execute on function notify_firm_verification_request to authenticated, anon;
grant execute on function admin_list_firms to authenticated, service_role;
grant execute on function admin_review_firm to authenticated, service_role;

-- Allow admins to update profiles (e.g. verification_status)
drop policy if exists "Admins can update profiles" on profiles;
create policy "Admins can update profiles"
  on profiles for update
  using (
    (auth.jwt()->>'email' in ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com'))
    or
    exists (
      select 1 from profiles where id = auth.uid() and (
        display_name ilike '%admin%' or agent_code ilike 'AG-ADMIN%'
      )
    )
    or
    (current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role')
  );

-- ============================================================
-- Check query to verify setup
-- ============================================================
select
  column_name, data_type
from information_schema.columns
where table_name = 'firms'
order by ordinal_position;
