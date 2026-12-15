-- =====================================================================
-- Sell Now or Store? (Andhra Pradesh)  -  Supabase database
-- Run this whole file once in Supabase: SQL Editor -> New query -> Run.
-- It is safe to run again (everything is "if not exists" / "or replace").
-- =====================================================================

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  full_name   text,
  phone       text,
  district    text,
  village     text,
  main_crops  text[] default '{}',
  farm_acres  numeric check (farm_acres is null or farm_acres >= 0),
  language    text default 'English' check (language in ('English', 'Telugu')),
  role        text not null default 'farmer' check (role in ('farmer', 'admin')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- is the signed-in user an admin?  (security definer so it can read profiles without RLS loops)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- a profile row is made automatically for every new account
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone, district)
  values (new.id, new.email,
          nullif(new.raw_user_meta_data ->> 'full_name', ''),
          nullif(new.raw_user_meta_data ->> 'phone', ''),
          nullif(new.raw_user_meta_data ->> 'district', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- farmers cannot make themselves admin; only admins (or the SQL editor) can change roles
create or replace function public.protect_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Only an admin can change roles';
  end if;
  if new.email is distinct from old.email and auth.uid() is not null and not public.is_admin() then
    new.email := old.email;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_protect on public.profiles;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile();

-- ---------------------------------------------------------------- saved decisions
create table if not exists public.saved_decisions (
  id               bigint generated always as identity primary key,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at       timestamptz not null default now(),
  crop             text not null,
  district         text,
  decision_date    date not null,
  price_rs_q       numeric not null check (price_rs_q > 0),
  quantity_q       numeric not null check (quantity_q > 0),
  storage_type     text,
  recommendation   text not null,
  expected_gain_rs numeric,
  forecast         jsonb,
  note             text,
  outcome_price_rs_q numeric check (outcome_price_rs_q is null or outcome_price_rs_q > 0),
  outcome_date     date
);
create index if not exists saved_decisions_user_idx on public.saved_decisions (user_id, created_at desc);

-- ---------------------------------------------------------------- price reports from farmers
create table if not exists public.price_reports (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  crop         text not null,
  district     text not null,
  market       text not null,
  report_date  date not null,
  price_rs_q   numeric not null check (price_rs_q between 100 and 100000),
  quantity_q   numeric check (quantity_q is null or quantity_q > 0),
  variety      text,
  note         text,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by  uuid references auth.users (id) on delete set null,
  reviewed_at  timestamptz
);
create index if not exists price_reports_status_idx on public.price_reports (status, report_date desc);
create index if not exists price_reports_user_idx on public.price_reports (user_id, created_at desc);

-- farmers may not approve their own reports
create or replace function public.protect_report()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.status := 'pending'; new.reviewed_by := null; new.reviewed_at := null;
    elsif new.status is distinct from old.status or new.reviewed_by is distinct from old.reviewed_by then
      raise exception 'Only an admin can review reports';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists price_reports_protect on public.price_reports;
create trigger price_reports_protect before insert or update on public.price_reports
  for each row execute function public.protect_report();

-- ---------------------------------------------------------------- feedback
create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  rating      int check (rating between 1 and 5),
  message     text not null check (length(message) between 1 and 2000)
);

-- ---------------------------------------------------------------- app activity (for the admin page)
create table if not exists public.app_events (
  id          bigint generated always as identity primary key,
  user_id     uuid default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  event       text not null,
  detail      jsonb
);
create index if not exists app_events_time_idx on public.app_events (created_at desc);

-- ---------------------------------------------------------------- row level security
alter table public.profiles        enable row level security;
alter table public.saved_decisions enable row level security;
alter table public.price_reports   enable row level security;
alter table public.feedback        enable row level security;
alter table public.app_events      enable row level security;

drop policy if exists "profile: read own or admin"   on public.profiles;
drop policy if exists "profile: update own or admin" on public.profiles;
create policy "profile: read own or admin"   on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy "profile: update own or admin" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

drop policy if exists "decisions: read own or admin" on public.saved_decisions;
drop policy if exists "decisions: insert own"        on public.saved_decisions;
drop policy if exists "decisions: update own"        on public.saved_decisions;
drop policy if exists "decisions: delete own"        on public.saved_decisions;
create policy "decisions: read own or admin" on public.saved_decisions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "decisions: insert own" on public.saved_decisions for insert to authenticated
  with check (user_id = auth.uid());
create policy "decisions: update own" on public.saved_decisions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "decisions: delete own" on public.saved_decisions for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "reports: read own, approved, or admin" on public.price_reports;
drop policy if exists "reports: insert own"                   on public.price_reports;
drop policy if exists "reports: admin review"                 on public.price_reports;
drop policy if exists "reports: delete own pending or admin"  on public.price_reports;
create policy "reports: read own, approved, or admin" on public.price_reports for select to authenticated
  using (user_id = auth.uid() or status = 'approved' or public.is_admin());
create policy "reports: insert own" on public.price_reports for insert to authenticated
  with check (user_id = auth.uid());
create policy "reports: admin review" on public.price_reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "reports: delete own pending or admin" on public.price_reports for delete to authenticated
  using ((user_id = auth.uid() and status = 'pending') or public.is_admin());

drop policy if exists "feedback: read own or admin" on public.feedback;
drop policy if exists "feedback: insert own"        on public.feedback;
create policy "feedback: read own or admin" on public.feedback for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "feedback: insert own" on public.feedback for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "events: insert own" on public.app_events;
drop policy if exists "events: admin read" on public.app_events;
create policy "events: insert own" on public.app_events for insert to authenticated
  with check (user_id = auth.uid());
create policy "events: admin read" on public.app_events for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------- admin summary view
create or replace view public.admin_overview with (security_invoker = true) as
select
  (select count(*) from public.profiles)                                         as users,
  (select count(*) from public.profiles where created_at > now() - interval '7 days') as new_users_7d,
  (select count(*) from public.saved_decisions)                                  as saved_decisions,
  (select count(*) from public.price_reports)                                    as price_reports,
  (select count(*) from public.price_reports where status = 'pending')           as pending_reports,
  (select count(*) from public.feedback)                                         as feedback,
  (select count(distinct user_id) from public.app_events
     where created_at > now() - interval '7 days')                               as active_users_7d;

-- ---------------------------------------------------------------- API access (only signed-in users; RLS decides which rows)
revoke all on public.profiles, public.saved_decisions, public.price_reports, public.feedback, public.app_events,
              public.admin_overview from anon;
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.saved_decisions to authenticated;
grant select, insert, update, delete on public.price_reports to authenticated;
grant select, insert on public.feedback to authenticated;
grant select, insert on public.app_events to authenticated;
grant select on public.admin_overview to authenticated;
grant execute on function public.is_admin() to authenticated;

-- =====================================================================
-- Make yourself admin (after you have signed up once in the app):
--   update public.profiles set role = 'admin' where email = 'your@email.com';
-- =====================================================================
