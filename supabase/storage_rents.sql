-- Storage rents told by farmers (warehouse, cold store ...), checked by an admin. The daily model build uses the
-- median of approved reports per district and storage option (at least 3 reports, last 18 months) instead of the
-- official/estimated rent, so each district gets its own real rent. Safe to run again.
create table if not exists public.storage_rents (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  district     text not null,
  kind         text not null check (kind in ('Durable', 'Dry chillies', 'Onion', 'Potato')),
  option       text not null check (length(option) between 1 and 60),
  place        text check (place is null or length(place) <= 80),
  rent_rs_q    numeric not null check (rent_rs_q between 0 and 1000),      -- Rs per quintal per month
  note         text check (note is null or length(note) <= 300),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by  uuid references auth.users (id) on delete set null,
  reviewed_at  timestamptz
);
create index if not exists storage_rents_status_idx on public.storage_rents (status, created_at desc);
alter table public.storage_rents enable row level security;

drop policy if exists "rents: read own or admin" on public.storage_rents;
drop policy if exists "rents: insert own" on public.storage_rents;
drop policy if exists "rents: admin update" on public.storage_rents;
drop policy if exists "rents: delete own or admin" on public.storage_rents;
create policy "rents: read own or admin" on public.storage_rents for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "rents: insert own" on public.storage_rents for insert to authenticated with check (user_id = auth.uid());
create policy "rents: admin update" on public.storage_rents for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "rents: delete own or admin" on public.storage_rents for delete to authenticated using (user_id = auth.uid() or public.is_admin());
grant select, insert, update, delete on public.storage_rents to authenticated;
revoke all on public.storage_rents from anon;

-- farmers cannot approve their own reports (same rule as price reports)
drop trigger if exists storage_rents_protect on public.storage_rents;
create trigger storage_rents_protect before insert or update on public.storage_rents
  for each row execute function public.protect_report();

-- medians for the daily build: numbers only, no names
create or replace function public.storage_rents_local()
returns table (district text, kind text, option text, rent double precision, n bigint)
language sql stable security definer set search_path = public as $$
  select r.district, r.kind, r.option, percentile_cont(0.5) within group (order by r.rent_rs_q)::double precision, count(*)
  from public.storage_rents r
  where r.status = 'approved' and r.created_at > now() - interval '18 months'
  group by 1, 2, 3;
$$;
revoke all on function public.storage_rents_local() from public;
grant execute on function public.storage_rents_local() to anon, authenticated;

select count(*) as storage_rent_reports from public.storage_rents;
