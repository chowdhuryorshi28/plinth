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

-- 7. Helper RPC for admin overview dashboard (security definer = bypasses RLS)
create or replace function admin_overview()
returns jsonb language plpgsql security definer as $$
declare
  result jsonb;
  v_users_total bigint := 0;
  v_users_7d bigint := 0;
  v_open_projects bigint := 0;
  v_active_deals bigint := 0;
  v_completed_deals bigint := 0;
  v_cancelled_deals bigint := 0;
  v_disputed_deals bigint := 0;
  v_awaiting_payment bigint := 0;
  v_value_completed numeric := 0;
  v_value_in_progress numeric := 0;
  v_paid_out numeric := 0;
  v_pending_withdrawals bigint := 0;
  v_pending_payments bigint := 0;
  v_open_disputes bigint := 0;
  v_pending_verifications bigint := 0;
begin
  -- Users
  select count(*) into v_users_total from profiles;
  select count(*) into v_users_7d from profiles where created_at >= now() - interval '7 days';

  -- Projects
  begin
    select count(*) into v_open_projects from projects where status in ('open','pending','active');
  exception when others then v_open_projects := 0; end;

  -- Deals
  begin
    select
      count(*) filter (where status in ('accepted','in_progress')),
      count(*) filter (where status = 'completed'),
      count(*) filter (where status = 'cancelled'),
      count(*) filter (where status in ('disputed','under_review')),
      count(*) filter (where status = 'awaiting_payment'),
      coalesce(sum(amount) filter (where status = 'completed'), 0),
      coalesce(sum(amount) filter (where status in ('accepted','in_progress')), 0)
    into v_active_deals, v_completed_deals, v_cancelled_deals, v_disputed_deals,
         v_awaiting_payment, v_value_completed, v_value_in_progress
    from deals;
  exception when others then null; end;

  -- Withdrawals
  begin
    select
      count(*) filter (where status in ('pending','requested')),
      coalesce(sum(amount) filter (where status in ('completed','paid')), 0)
    into v_pending_withdrawals, v_paid_out
    from withdrawals;
  exception when others then null; end;

  -- Payments
  begin
    select count(*) into v_pending_payments
    from payments where status in ('pending','requested');
  exception when others then v_pending_payments := 0; end;

  -- Disputes
  begin
    select count(*) into v_open_disputes
    from disputes where status in ('open','pending');
  exception when others then v_open_disputes := v_disputed_deals; end;

  -- Verifications
  select count(*) into v_pending_verifications
  from profile_verifications where status = 'pending';

  result := jsonb_build_object(
    'users_total', v_users_total,
    'users_7d', v_users_7d,
    'open_projects', v_open_projects,
    'active_deals', v_active_deals,
    'completed_deals', v_completed_deals,
    'cancelled_deals', v_cancelled_deals,
    'disputed_deals', v_disputed_deals,
    'awaiting_payment', v_awaiting_payment,
    'value_total', v_value_completed + v_value_in_progress,
    'value_completed', v_value_completed,
    'value_in_progress', v_value_in_progress,
    'fees_total', round((v_value_completed + v_value_in_progress) * 0.1),
    'fees_earned', round(v_value_completed * 0.1),
    'fees_pending', round(v_value_in_progress * 0.1),
    'paid_out', v_paid_out,
    'owed_to_users', greatest(0, round(v_value_completed * 0.9) - v_paid_out),
    'pending_withdrawals', v_pending_withdrawals,
    'pending_payments', v_pending_payments + v_awaiting_payment,
    'open_disputes', greatest(v_open_disputes, v_disputed_deals),
    'pending_verifications', v_pending_verifications
  );
  return result;
end;
$$;

