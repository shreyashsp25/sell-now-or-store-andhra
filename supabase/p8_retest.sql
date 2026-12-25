-- Re-test of 25 Dec 2026: applied to the live database as migration p8_alert_district.

-- Alerts watch the user's district by default (re-test 25 Dec 2026: 100). A district alert (district = current LGD code,
-- no mandi) uses the median of that district's mandis on their newest day; the title names the district.
create or replace function public.push_due() returns jsonb
language sql stable security definer set search_path to 'public', 'private' as $$
  with raw as (
    select crop, market, arrival_date d, modal_price::numeric p from public.mandi_prices_clean
    where arrival_date >= current_date - 16 and price_unit = 'quintal' and modal_price >= 100 and crop is not null),
  q as (select crop, lower(regexp_replace(market, '\s+APMC$', '', 'i')) market, d, p from raw),
  qd as (select r.crop, m.district_lgd lgd, r.d, r.p from raw r
         join (select distinct source_name, market_id from public.market_aliases) al on al.source_name = r.market join public.markets m on m.id = al.market_id
         where m.district_lgd is not null),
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
  dlast as (select crop, lgd, max(d) d from qd group by crop, lgd),
  dnow as (select qd.crop, qd.lgd, l.d, percentile_cont(0.5) within group (order by qd.p) now
           from qd join dlast l on l.crop = qd.crop and l.lgd = qd.lgd and qd.d = l.d
           where l.d >= current_date - 4 group by qd.crop, qd.lgd, l.d),
  dbefore as (select qd.crop, qd.lgd, percentile_cont(0.5) within group (order by qd.p) b
              from qd join dlast l on l.crop = qd.crop and l.lgd = qd.lgd
              where l.d - qd.d between 6 and 10 group by qd.crop, qd.lgd),
  cand as (
    select a.id, a.user_id, a.crop, coalesce(a.market, gd.name) place, a.direction, a.target_rs_q,
           case when a.market is not null then mn.now when a.district is not null then dn.now else n.now end now,
           case when a.market is not null then mn.d when a.district is not null then dn.d else n.d end d,
           case when a.market is not null then mb.b when a.district is not null then db.b else b.b end b
    from public.price_alerts a
    left join now_ n on n.crop = a.crop
    left join before_ b on b.crop = a.crop
    left join mnow mn on a.market is not null and mn.crop = a.crop and mn.market = lower(regexp_replace(a.market, '\s+APMC$', '', 'i'))
    left join mbefore mb on a.market is not null and mb.crop = a.crop and mb.market = lower(regexp_replace(a.market, '\s+APMC$', '', 'i'))
    left join dnow dn on a.market is null and a.district is not null and dn.crop = a.crop and dn.lgd = a.district
    left join dbefore db on a.market is null and a.district is not null and db.crop = a.crop and db.lgd = a.district
    left join public.geo_districts gd on a.market is null and gd.lgd_code = a.district
    where a.active and a.variety is null)
  select coalesce(jsonb_agg(jsonb_build_object('alert_id', c.id, 'user_id', c.user_id, 'crop', c.crop, 'market', c.place,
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
