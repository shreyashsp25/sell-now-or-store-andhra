-- Five-user review (24 Dec 2026): applied to the live database as migrations p7_alert_market and p7_fpo_member_details.
-- Kept here so the repository has the same definitions (re-running is safe: IF NOT EXISTS / CREATE OR REPLACE).

-- migration 20261224160024 p7_alert_market
-- A price alert can name the farmer's own mandi (the feed's market name). Background checks then use that mandi's
-- latest-day median; alerts without a mandi keep the all-Andhra median (labelled "any mandi" in the app).
alter table public.price_alerts add column if not exists market text;

create or replace function public.push_due() returns jsonb
language sql stable security definer set search_path to 'public', 'private' as $$
  with q as (
    select crop, market, arrival_date d, modal_price::numeric p from public.mandi_prices_clean
    where arrival_date >= current_date - 16 and price_unit = 'quintal' and modal_price >= 100 and crop is not null),
  last as (select crop, max(d) d from q group by crop),
  now_ as (select q.crop, l.d, percentile_cont(0.5) within group (order by q.p) now from q join last l on l.crop = q.crop and q.d = l.d
           where l.d >= current_date - 4 group by q.crop, l.d),
  before_ as (select q.crop, percentile_cont(0.5) within group (order by q.p) b from q join last l on l.crop = q.crop
              where l.d - q.d between 6 and 10 group by q.crop),
  mlast as (select crop, market, max(d) d from q group by crop, market),
  mnow as (select q.crop, q.market, l.d, percentile_cont(0.5) within group (order by q.p) now
           from q join mlast l on l.crop = q.crop and l.market = q.market and q.d = l.d
           where l.d >= current_date - 4 group by q.crop, q.market, l.d),
  mbefore as (select q.crop, q.market, percentile_cont(0.5) within group (order by q.p) b
              from q join mlast l on l.crop = q.crop and l.market = q.market
              where l.d - q.d between 6 and 10 group by q.crop, q.market),
  cand as (
    select a.id, a.user_id, a.crop, a.market, a.direction, a.target_rs_q,
           case when a.market is null then n.now else mn.now end now,
           case when a.market is null then n.d else mn.d end d,
           case when a.market is null then b.b else mb.b end b
    from public.price_alerts a
    left join now_ n on n.crop = a.crop
    left join before_ b on b.crop = a.crop
    left join mnow mn on a.market is not null and mn.crop = a.crop and mn.market = a.market
    left join mbefore mb on a.market is not null and mb.crop = a.crop and mb.market = a.market
    where a.active and a.variety is null)
  select coalesce(jsonb_agg(jsonb_build_object('alert_id', c.id, 'user_id', c.user_id, 'crop', c.crop, 'market', c.market,
           'direction', c.direction, 'target', c.target_rs_q, 'now', round(c.now::numeric),
           'pct', round((100 * (c.now - c.b) / nullif(c.b, 0))::numeric, 1), 'day', c.d)), '[]'::jsonb)
  from cand c
  where c.now is not null
    and not exists (select 1 from private.push_log l where l.alert_id = c.id and l.day = current_date)
    and exists (select 1 from public.push_subscriptions s where s.user_id = c.user_id)
    and case c.direction when 'above' then c.now >= c.target_rs_q when 'below' then c.now <= c.target_rs_q
             else c.b is not null and abs(100 * (c.now - c.b) / c.b) >= c.target_rs_q end
$$;
revoke all on function public.push_due() from public, anon, authenticated;

-- migration 20261224162035 p7_fpo_member_details
-- FPO deliveries: the member's phone and village, so two members called Ramu can be told apart and picked from a saved list.
-- Readable only under the existing fpo_records policies (managers of the FPO; a member sees only their own rows).
alter table public.fpo_records add column if not exists member_phone text;
alter table public.fpo_records add column if not exists member_village text;
alter table public.fpo_records drop constraint if exists fpo_records_member_phone_ok;
alter table public.fpo_records add constraint fpo_records_member_phone_ok check (member_phone is null or member_phone ~ '^[0-9]{10}$');
alter table public.fpo_records drop constraint if exists fpo_records_member_village_len;
alter table public.fpo_records add constraint fpo_records_member_village_len check (member_village is null or length(member_village) <= 80);

-- migration p7_alert_market_names (24 Dec 2026, later the same day)
-- Alerts that name a mandi match the feed's name with or without "APMC" ("Adoni" = "Adoni APMC").
create or replace function public.push_due() returns jsonb
language sql stable security definer set search_path to 'public', 'private' as $$
  with q as (
    select crop, lower(regexp_replace(market, '\s+APMC$', '', 'i')) market, arrival_date d, modal_price::numeric p from public.mandi_prices_clean
    where arrival_date >= current_date - 16 and price_unit = 'quintal' and modal_price >= 100 and crop is not null),
  last as (select crop, max(d) d from q group by crop),
  now_ as (select q.crop, l.d, percentile_cont(0.5) within group (order by q.p) now from q join last l on l.crop = q.crop and q.d = l.d
           where l.d >= current_date - 4 group by q.crop, l.d),
  before_ as (select q.crop, percentile_cont(0.5) within group (order by q.p) b from q join last l on l.crop = q.crop
              where l.d - q.d between 6 and 10 group by q.crop),
  mlast as (select crop, market, max(d) d from q group by crop, market),
  mnow as (select q.crop, q.market, l.d, percentile_cont(0.5) within group (order by q.p) now
           from q join mlast l on l.crop = q.crop and l.market = q.market and q.d = l.d
           where l.d >= current_date - 4 group by q.crop, q.market, l.d),
  mbefore as (select q.crop, q.market, percentile_cont(0.5) within group (order by q.p) b
              from q join mlast l on l.crop = q.crop and l.market = q.market
              where l.d - q.d between 6 and 10 group by q.crop, q.market),
  cand as (
    select a.id, a.user_id, a.crop, a.market, a.direction, a.target_rs_q,
           case when a.market is null then n.now else mn.now end now,
           case when a.market is null then n.d else mn.d end d,
           case when a.market is null then b.b else mb.b end b
    from public.price_alerts a
    left join now_ n on n.crop = a.crop
    left join before_ b on b.crop = a.crop
    left join mnow mn on a.market is not null and mn.crop = a.crop and mn.market = lower(regexp_replace(a.market, '\s+APMC$', '', 'i'))
    left join mbefore mb on a.market is not null and mb.crop = a.crop and mb.market = lower(regexp_replace(a.market, '\s+APMC$', '', 'i'))
    where a.active and a.variety is null)
  select coalesce(jsonb_agg(jsonb_build_object('alert_id', c.id, 'user_id', c.user_id, 'crop', c.crop, 'market', c.market,
           'direction', c.direction, 'target', c.target_rs_q, 'now', round(c.now::numeric),
           'pct', round((100 * (c.now - c.b) / nullif(c.b, 0))::numeric, 1), 'day', c.d)), '[]'::jsonb)
  from cand c
  where c.now is not null
    and not exists (select 1 from private.push_log l where l.alert_id = c.id and l.day = current_date)
    and exists (select 1 from public.push_subscriptions s where s.user_id = c.user_id)
    and case c.direction when 'above' then c.now >= c.target_rs_q when 'below' then c.now <= c.target_rs_q
             else c.b is not null and abs(100 * (c.now - c.b) / c.b) >= c.target_rs_q end
$$;
revoke all on function public.push_due() from public, anon, authenticated;
