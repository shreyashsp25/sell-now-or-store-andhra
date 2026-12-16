-- Run once in Supabase (already applied to the live project on 17 Dec 2026).
create table if not exists public.price_alerts (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  crop         text not null,
  variety      text,
  district     text,
  direction    text not null check (direction in ('above', 'below')),
  target_rs_q  numeric not null check (target_rs_q > 0 and target_rs_q < 10000000),
  unit         text not null default 'quintal',
  unit_kg      numeric check (unit_kg is null or (unit_kg > 0 and unit_kg <= 500)),
  active       boolean not null default true,
  last_hit_at  timestamptz
);
alter table public.price_alerts enable row level security;
drop policy if exists "alerts: own" on public.price_alerts;
create policy "alerts: own" on public.price_alerts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.price_alerts to authenticated;

-- Admins: mandi reports far from the 30-day median of the same crop + variety.
create or replace function public.suspicious_prices(days int default 14)
returns table (arrival_date date, market text, district text, crop text, variety text, modal_price numeric, typical numeric, ratio numeric)
language sql stable security definer set search_path = public as $$
  with base as (
    select m.arrival_date, m.market, m.district, m.crop, m.variety, m.modal_price::numeric as p
    from public.mandi_prices m where m.arrival_date > current_date - 30 and m.modal_price > 0 and m.crop is not null),
  stats as (
    select crop, variety, percentile_cont(0.5) within group (order by p) as med, count(*) as n from base group by crop, variety having count(*) >= 8)
  select b.arrival_date, b.market, b.district, b.crop, b.variety, b.p, round(s.med::numeric, 0), round((b.p / s.med)::numeric, 2)
  from base b join stats s using (crop, variety)
  where b.arrival_date > current_date - days and (b.p > 2.5 * s.med or b.p < 0.4 * s.med) and public.is_admin()
  order by b.arrival_date desc limit 200;
$$;
revoke all on function public.suspicious_prices(int) from public;
grant execute on function public.suspicious_prices(int) to authenticated;
