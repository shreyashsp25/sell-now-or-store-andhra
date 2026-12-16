-- Bag / crate / box sizes at mandis, told by farmers, checked by an admin (applied to the live project on 17 Dec 2026).
create table if not exists public.unit_reports (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  crop         text not null check (length(crop) between 1 and 60),
  district     text not null check (length(district) between 1 and 60),
  market       text check (market is null or length(market) <= 80),
  unit         text not null check (unit in ('bag', 'crate', 'box')),
  net_kg       numeric not null check (net_kg > 0 and net_kg <= 500),
  note         text check (note is null or length(note) <= 300),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by  uuid references auth.users (id) on delete set null,
  reviewed_at  timestamptz
);
create index if not exists unit_reports_status_idx on public.unit_reports (status, created_at desc);
alter table public.unit_reports enable row level security;
drop policy if exists "units: read own or admin" on public.unit_reports;
drop policy if exists "units: insert own" on public.unit_reports;
drop policy if exists "units: admin update" on public.unit_reports;
drop policy if exists "units: delete own or admin" on public.unit_reports;
create policy "units: read own or admin" on public.unit_reports for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "units: insert own" on public.unit_reports for insert to authenticated with check (user_id = auth.uid());
create policy "units: admin update" on public.unit_reports for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "units: delete own or admin" on public.unit_reports for delete to authenticated using (user_id = auth.uid() or public.is_admin());
grant select, insert, update, delete on public.unit_reports to authenticated;
revoke all on public.unit_reports from anon;
drop trigger if exists unit_reports_protect on public.unit_reports;
create trigger unit_reports_protect before insert or update on public.unit_reports for each row execute function public.protect_report();

create or replace function public.unit_sizes(p_crop text)
returns table (district text, market text, unit text, net_kg double precision, n bigint)
language sql stable security definer set search_path = public as $$
  select r.district, coalesce(r.market, ''), r.unit, percentile_cont(0.5) within group (order by r.net_kg)::double precision, count(distinct r.user_id)
  from public.unit_reports r
  where r.status = 'approved' and r.created_at > now() - interval '24 months' and r.crop = p_crop
  group by 1, 2, 3 having count(distinct r.user_id) >= 2;
$$;
revoke all on function public.unit_sizes(text) from public;
grant execute on function public.unit_sizes(text) to anon, authenticated;
