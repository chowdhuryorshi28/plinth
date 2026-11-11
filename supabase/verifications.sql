-- ============================================================
-- Plinth Identity Profile Verification System (National ID & Student ID)
-- Run this in your Supabase project: SQL Editor -> New query -> Paste -> Run
-- ============================================================

-- 1. Add verification columns to profiles table if they don't exist
alter table profiles
  add column if not exists verification_status text default 'unverified',
  add column if not exists verification_rejection_reason text,
  add column if not exists verified_at timestamptz;

-- 2. Create the profile_verifications table for secure NID storage
create table if not exists profile_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references profiles(id) on delete cascade,
  user_email text,                -- stored at submission time for admin emails
  nid_number text default '',
  nid_front_path text not null,
  nid_back_path text default '',
  status text not null default 'pending', -- 'pending', 'verified', 'rejected'
  rejection_reason text,
  submitted_at timestamptz default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references profiles(id)
);

-- If the table already exists, add the user_email column if missing
alter table profile_verifications add column if not exists user_email text;
alter table profile_verifications alter column nid_number drop not null;
alter table profile_verifications alter column nid_back_path drop not null;

-- 3. Enable Row Level Security and grant table permissions
alter table profile_verifications enable row level security;

-- Grant table-level access to authenticated and service_role
grant all on table profile_verifications to authenticated, service_role;
grant select on table profile_verifications to anon;
grant all on table notifications to authenticated, service_role;
grant select on table notifications to anon;

-- Users can view their own verification record
drop policy if exists "Users can view own verification" on profile_verifications;
create policy "Users can view own verification"
  on profile_verifications for select
  using (auth.uid() = user_id);

-- Users can insert their own verification
drop policy if exists "Users can insert own verification" on profile_verifications;
create policy "Users can insert own verification"
  on profile_verifications for insert
  with check (auth.uid() = user_id);

-- Users can update their own verification (e.g. re-submit after rejection)
drop policy if exists "Users can update own verification" on profile_verifications;
create policy "Users can update own verification"
  on profile_verifications for update
  using (auth.uid() = user_id);

-- Admins can view all verifications
drop policy if exists "Admins can view all verifications" on profile_verifications;
create policy "Admins can view all verifications"
  on profile_verifications for select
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

-- Admins can update any verification
drop policy if exists "Admins can update all verifications" on profile_verifications;
create policy "Admins can update all verifications"
  on profile_verifications for update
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

-- Admins can update profiles (e.g. verification_status, verified_at)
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

-- 4. Helper RPC for admin to list verifications
create or replace function admin_list_verifications(p_status text default null)
returns table (
  id uuid,
  user_id uuid,
  nid_number text,
  nid_front_path text,
  nid_back_path text,
  status text,
  rejection_reason text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  display_name text,
  email text,
  agent_code text,
  avatar_url text
) language plpgsql security definer as $$
begin
  return query
  select
    v.id,
    v.user_id,
    v.nid_number,
    v.nid_front_path,
    v.nid_back_path,
    v.status,
    v.rejection_reason,
    v.submitted_at,
    v.reviewed_at,
    p.display_name,
    u.email::text,
    p.agent_code,
    p.avatar_url
  from profile_verifications v
  join profiles p on p.id = v.user_id
  left join auth.users u on u.id = v.user_id
  where (p_status is null or v.status = p_status)
  order by
    case when v.status = 'pending' then 0 else 1 end,
    v.submitted_at desc;
end;
$$;

-- 5. Helper RPC for admin to approve or reject verification
create or replace function admin_review_verification(
  p_verification_id uuid,
  p_approve boolean,
  p_reason text default null
) returns void language plpgsql security definer as $$
declare
  v_user_id uuid;
  v_new_status text;
begin
  select user_id into v_user_id
  from profile_verifications
  where id = p_verification_id;

  if v_user_id is null then
    raise exception 'Verification record not found';
  end if;

  if p_approve then
    v_new_status := 'verified';
    
    update profile_verifications
    set
      status = 'verified',
      rejection_reason = null,
      reviewed_at = now(),
      reviewed_by = auth.uid()
    where id = p_verification_id;

    update profiles
    set
      verification_status = 'verified',
      verification_rejection_reason = null,
      verified_at = now()
    where id = v_user_id;

    -- Also mirror status to firms if user is a registered firm
    update firms
    set
      verification_status = 'verified',
      verified_at = now(),
      verified_by = auth.uid(),
      rejection_reason = null
    where profile_id = v_user_id;

    -- Send notification to user
    insert into notifications (user_id, message, link)
    values (
      v_user_id,
      'Your Identity verification (NID / Student ID) has been approved! Your profile is verified with a tick mark and full access.',
      '/profile'
    );
  else
    v_new_status := 'rejected';

    update profile_verifications
    set
      status = 'rejected',
      rejection_reason = p_reason,
      reviewed_at = now(),
      reviewed_by = auth.uid()
    where id = p_verification_id;

    update profiles
    set
      verification_status = 'rejected',
      verification_rejection_reason = p_reason
    where id = v_user_id;

    -- Also mirror status to firms if user is a registered firm
    update firms
    set
      verification_status = 'rejected',
      rejection_reason = p_reason
    where profile_id = v_user_id;

    -- Send notification to user
    insert into notifications (user_id, message, link)
    values (
      v_user_id,
      coalesce('Your Identity verification was not approved: ' || p_reason || '. Please re-submit a clear photo of your ID card.', 'Your Identity verification was rejected. Please re-submit your ID card.'),
      '/verify'
    );
  end if;
end;
$$;

-- 6. Helper RPC to check if current logged-in user is admin
create or replace function is_admin()
returns boolean language sql security definer as $$
  select coalesce(
    exists (
      select 1 from auth.users
      where id = auth.uid()
      and (
        email in ('screwedone7@gmail.com', '2109026.doa.ruet@gmail.com')
        or raw_user_meta_data->>'role' = 'admin'
      )
    )
    or exists (
      select 1 from profiles
      where id = auth.uid()
      and (
        display_name ilike '%admin%'
        or agent_code ilike 'AG-ADMIN%'
      )
    ),
    false
  );
$$;

-- 7. Helper RPC for admin overview dashboard
create or replace function admin_overview()
returns jsonb language plpgsql security definer as $$
declare
  result jsonb;
begin
  result := jsonb_build_object(
    'open_disputes', 0,
    'pending_payments', 0,
    'pending_withdrawals', 0,
    'value_total', 0,
    'value_completed', 0,
    'value_in_progress', 0,
    'fees_total', 0,
    'fees_earned', 0,
    'fees_pending', 0,
    'paid_out', 0
  );
  return result;
end;
$$;

