-- Measurement system: trading-unit rules, original vs normalised prices, reporting-unit change monitor.
-- Safe to re-run. Never changes a stored price: the original quote stays in mandi_prices.modal_price.

-- ---------------------------------------------------------------- 1. original unit of every stored quote
-- Agmarknet (data.gov.in) publishes Rs per quintal. The column records that, so a future source with another
-- unit is stored as it came and normalised only through the rules below.
alter table public.mandi_prices add column if not exists price_unit text not null default 'quintal'
  check (price_unit in ('quintal', 'kg', 'tonne', 'piece', 'hundred', 'thousand', 'unknown'));
create index if not exists mandi_prices_series_idx on public.mandi_prices (market, commodity, variety, arrival_date);

-- ---------------------------------------------------------------- 2. trading-unit rules (with effective dates)
-- One row = "in this place, for this crop (variety, stage), this unit means this many kg (or pieces)", from a source,
-- valid from a date until another date. The most specific rule valid on the day wins (market > district > state;
-- variety > crop). A rule is only used when it has a source; `basis` says what kind of source.
create table if not exists public.unit_rules (
  id          bigint generated always as identity primary key,
  commodity   text not null check (length(commodity) between 1 and 60),
  variety_key text check (variety_key is null or length(variety_key) <= 80),
  stage       text check (stage is null or stage in ('fresh', 'dry', 'processed', 'seed')),
  state       text not null default 'Andhra Pradesh',
  district    text check (district is null or length(district) <= 60),
  market      text check (market is null or length(market) <= 80),
  unit        text not null check (unit in ('bag', 'sack', 'gunny', 'crate', 'box', 'carton', 'basket', 'bale',
                                             'bunch', 'bundle', 'lot', 'piece', 'litre')),
  net_kg      numeric check (net_kg is null or (net_kg > 0 and net_kg <= 500)),
  pieces      numeric check (pieces is null or (pieces > 0 and pieces <= 100000)),
  basis       text not null check (basis in ('official', 'published', 'farmer_reports', 'admin')),
  source      text not null check (length(source) between 3 and 400),
  source_url  text check (source_url is null or source_url ~ '^https://'),
  valid_from  date not null default current_date,
  valid_to    date check (valid_to is null or valid_to >= valid_from),
  verified    boolean not null default false,
  note        text check (note is null or length(note) <= 300),
  created_at  timestamptz not null default now(),
  check (net_kg is not null or pieces is not null)
);
create index if not exists unit_rules_crop_idx on public.unit_rules (commodity, unit, valid_from desc);
alter table public.unit_rules enable row level security;
drop policy if exists "unit rules: read verified" on public.unit_rules;
drop policy if exists "unit rules: admin all" on public.unit_rules;
create policy "unit rules: read verified" on public.unit_rules for select to anon, authenticated using (verified or public.is_admin());
create policy "unit rules: admin all" on public.unit_rules for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.unit_rules to anon, authenticated;
grant insert, update, delete on public.unit_rules to authenticated;
drop trigger if exists unit_rules_history on public.unit_rules;
create trigger unit_rules_history after insert or update or delete on public.unit_rules for each row execute function public.log_change('id');

-- The rule that applies to a crop/unit in a place on a day (null when none: the app then asks for the weight).
create or replace function public.unit_rule_for(p_commodity text, p_unit text, p_district text default null,
  p_market text default null, p_variety_key text default null, p_day date default current_date)
returns table (id bigint, net_kg numeric, pieces numeric, basis text, source text, source_url text, valid_from date, scope text)
language sql stable security definer set search_path = public as $$
  select r.id, r.net_kg, r.pieces, r.basis, r.source, r.source_url, r.valid_from,
         case when r.market is not null then 'market' when r.district is not null then 'district' else 'state' end
  from public.unit_rules r
  where r.verified and r.commodity = p_commodity and r.unit = p_unit
    and r.valid_from <= p_day and (r.valid_to is null or r.valid_to >= p_day)
    and (r.market is null or r.market = regexp_replace(coalesce(p_market, ''), '\s+APMC$', ''))
    and (r.district is null or r.district = p_district)
    and (r.variety_key is null or r.variety_key = p_variety_key)
  order by (r.market is not null) desc, (r.district is not null) desc, (r.variety_key is not null) desc, r.valid_from desc
  limit 1
$$;
grant execute on function public.unit_rule_for(text, text, text, text, text, date) to anon, authenticated;

-- Farmers' bag-size reports may now name any package type.
alter table public.unit_reports drop constraint if exists unit_reports_unit_check;
alter table public.unit_reports add constraint unit_reports_unit_check
  check (unit in ('bag', 'sack', 'gunny', 'crate', 'box', 'carton', 'basket', 'bale'));

-- ---------------------------------------------------------------- 3. reporting-unit change monitor
-- A quote about 10x / 100x / 1000x away from the same series' recent median (same market, commodity, variety,
-- previous 60 days, at least 3 quotes) is almost always a unit change (Rs per kg or per 10 kg typed into a Rs per
-- quintal field), not a real price move. Such quotes are flagged and kept out of every price, chart, forecast and
-- alert until an admin marks them genuine. Other extreme quotes (5x+ away) are flagged as 'outlier' for review
-- but stay in, because a real crash or spike must not be hidden.
create table if not exists public.unit_anomalies (
  arrival_date date not null,
  market       text not null,
  commodity    text not null,
  variety      text not null,
  grade        text not null,
  crop         text,
  modal_price  numeric not null,
  series_median numeric not null,
  ratio        numeric not null,
  guess        text not null check (guess in ('x1000', 'x100', 'x10', '/10', '/100', '/1000', 'outlier')),
  status       text not null default 'open' check (status in ('open', 'unit_change', 'genuine')),
  detected_at  timestamptz not null default now(),
  reviewed_by  uuid references auth.users (id) on delete set null,
  reviewed_at  timestamptz,
  primary key (arrival_date, market, commodity, variety, grade)
);
alter table public.unit_anomalies enable row level security;
drop policy if exists "unit anomalies: admin read" on public.unit_anomalies;
drop policy if exists "unit anomalies: admin update" on public.unit_anomalies;
create policy "unit anomalies: admin read" on public.unit_anomalies for select to authenticated using (public.is_admin());
create policy "unit anomalies: admin update" on public.unit_anomalies for update to authenticated using (public.is_admin()) with check (public.is_admin());
-- Anyone may read the rows that are being kept out (public price data; needed by the security-invoker view below).
drop policy if exists "unit anomalies: read exclusions" on public.unit_anomalies;
create policy "unit anomalies: read exclusions" on public.unit_anomalies for select to anon, authenticated
  using (guess <> 'outlier' and status in ('open', 'unit_change'));
grant select, update on public.unit_anomalies to authenticated;
grant select on public.unit_anomalies to anon;
drop trigger if exists unit_anomalies_history on public.unit_anomalies;
create trigger unit_anomalies_history after update on public.unit_anomalies for each row execute function public.log_change('arrival_date');

-- The same rule as web/src/lib/units.ts unitShiftGuess (kept identical; tested on both sides).
create or replace function public.unit_shift_guess(p_ratio numeric) returns text language sql immutable as $$
  select case
    when p_ratio is null or p_ratio <= 0 then null
    when abs(log(p_ratio) - 3) <= 0.15 then 'x1000'
    when abs(log(p_ratio) - 2) <= 0.15 then 'x100'
    when abs(log(p_ratio) - 1) <= 0.15 then 'x10'
    when abs(log(p_ratio) + 1) <= 0.15 then '/10'
    when abs(log(p_ratio) + 2) <= 0.15 then '/100'
    when abs(log(p_ratio) + 3) <= 0.15 then '/1000'
    when p_ratio >= 5 or p_ratio <= 0.2 then 'outlier'
    else null end
$$;

-- Check quotes that arrived on or after p_since. Returns the number of new flags.
create or replace function private.check_unit_shifts(p_since date default current_date - 3) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with cand as (
    select m.arrival_date, m.market, m.commodity, m.variety, m.grade, m.crop, m.modal_price,
      (select percentile_cont(0.5) within group (order by p.modal_price) from public.mandi_prices p
        where p.market = m.market and p.commodity = m.commodity and p.variety = m.variety
          and p.arrival_date between m.arrival_date - 60 and m.arrival_date - 1 and p.modal_price > 0) med,
      (select count(*) from public.mandi_prices p
        where p.market = m.market and p.commodity = m.commodity and p.variety = m.variety
          and p.arrival_date between m.arrival_date - 60 and m.arrival_date - 1 and p.modal_price > 0) n
    from public.mandi_prices m where m.arrival_date >= p_since and m.modal_price > 0),
  g as (select c.*, (c.modal_price / c.med)::numeric r, public.unit_shift_guess((c.modal_price / c.med)::numeric) guess
        from cand c where c.n >= 3 and c.med > 0)
  insert into public.unit_anomalies (arrival_date, market, commodity, variety, grade, crop, modal_price, series_median, ratio, guess)
  select arrival_date, market, commodity, variety, grade, crop, modal_price, med, round(r, 4), guess from g where guess is not null
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.check_unit_shifts(date) from public, anon, authenticated;

-- ---------------------------------------------------------------- 4. clean prices with the normalised figure beside the original
-- Leaves out quotes flagged as a unit change (open or confirmed). Original price and unit are kept; price_per_kg is
-- calculated only for weight units.
create or replace view public.mandi_prices_clean with (security_invoker = true) as
  select m.*,
    case m.price_unit when 'quintal' then m.modal_price / 100 when 'kg' then m.modal_price when 'tonne' then m.modal_price / 1000 end as price_per_kg
  from public.mandi_prices m
  where not exists (select 1 from public.unit_anomalies a
    where a.arrival_date = m.arrival_date and a.market = m.market and a.commodity = m.commodity and a.variety = m.variety
      and a.grade = m.grade and a.guess <> 'outlier' and a.status in ('open', 'unit_change'));
grant select on public.mandi_prices_clean to anon, authenticated;

create or replace view public.mandi_weekly with (security_invoker = true) as
  select crop, district, regexp_replace(market, '\s+APMC$', '') as market,
    date_trunc('week', arrival_date::timestamptz)::date as week,
    percentile_cont(0.5) within group (order by modal_price::double precision) as price,
    count(*) as n_reports, max(arrival_date) as last_day
  from public.mandi_prices_clean
  where crop is not null and modal_price >= 100 and price_unit = 'quintal'
  group by crop, district, regexp_replace(market, '\s+APMC$', ''), date_trunc('week', arrival_date::timestamptz)::date;
grant select on public.mandi_weekly to anon, authenticated;

-- Admin view of the flags.
create or replace function public.unit_anomaly_list(p_status text default 'open')
returns setof public.unit_anomalies language sql stable security definer set search_path = public as $$
  select * from public.unit_anomalies where public.is_admin() and (p_status = 'all' or status = p_status)
  order by arrival_date desc, commodity limit 500
$$;
grant execute on function public.unit_anomaly_list(text) to authenticated;

-- Daily after the afternoon collection.
select cron.unschedule('unit-shift-check') where exists (select 1 from cron.job where jobname = 'unit-shift-check');
select cron.schedule('unit-shift-check', '20 14 * * *', $$select private.check_unit_shifts(current_date - 3)$$);

-- ---------------------------------------------------------------- 5. sourced starting rules (published sources; farmer can change)
-- Applied as migration unit_rules_seed_tomato (18 Dec 2026). Every row names its source. No rule without a source.
insert into public.unit_rules (commodity, stage, market, unit, net_kg, basis, source, source_url, valid_from, verified, note)
select * from (values
 ('Tomato', 'fresh', 'Madanapalli', 'crate', 25::numeric, 'published',
  'Madanapalli market profile: weighment by crate system, 25 kg crate; FreshPlaza (from Deccan Chronicle): Madanapalle 25-kg crate prices',
  'https://www.freshplaza.com/asia/article/9630014/tomato-farmers-are-experiencing-a-significant-price-increase/', date '2024-01-01', true,
  'Starting value only; the farmer can change it.'),
 ('Tomato', 'fresh', 'Madanapalli', 'box', 15::numeric, 'published',
  'FreshPlaza (from Deccan Chronicle): 15-kg box in Madanapalle, Punganur, Palamaner local markets',
  'https://www.freshplaza.com/asia/article/9630014/tomato-farmers-are-experiencing-a-significant-price-increase/', date '2024-01-01', true,
  'Some reports call the 15 kg pack a crate; shown only for box.'),
 ('Tomato', 'fresh', 'Punganur', 'box', 15::numeric, 'published',
  'FreshPlaza (from Deccan Chronicle): 15-kg box in Madanapalle, Punganur, Palamaner local markets',
  'https://www.freshplaza.com/asia/article/9630014/tomato-farmers-are-experiencing-a-significant-price-increase/', date '2024-01-01', true, null),
 ('Tomato', 'fresh', 'Palamaner', 'box', 15::numeric, 'published',
  'FreshPlaza (from Deccan Chronicle): 15-kg box in Madanapalle, Punganur, Palamaner local markets',
  'https://www.freshplaza.com/asia/article/9630014/tomato-farmers-are-experiencing-a-significant-price-increase/', date '2024-01-01', true, null)
) v(commodity, stage, market, unit, net_kg, basis, source, source_url, valid_from, verified, note)
where not exists (select 1 from public.unit_rules r where r.commodity = v.commodity and r.market = v.market and r.unit = v.unit);
