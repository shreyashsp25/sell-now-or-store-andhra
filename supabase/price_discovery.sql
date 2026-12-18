-- Part 3.5B: hierarchical price discovery. One call returns, for a crop + variety + place, the best verified quote at
-- each level, never mixing levels:
--   A current local      exact variety, the chosen mandi (or the district if no mandi), reported in the last 3 days
--   B recent local       exact variety, the chosen district, most recent within 365 days (older than A)
--   C nearby             exact variety, a district that shares a former (13-district) district with the chosen one, 30 days
--   D regional           exact variety, elsewhere in Andhra (30 days), or a neighbouring state (reference_prices, 30 days)
--   E national           exact variety, other Indian states beyond the neighbours: not collected yet (always empty)
--   F historical         last quote of the variety in Andhra on any date (live table or the 2001-2026 archive),
--                        plus the same month of an earlier year (previous season)
--   G model estimate     only in the app, where a validated district model exists (never computed here)
--   H general crop       all varieties of the crop, chosen district (else Andhra), last 7 days - labelled "all varieties"
--   I nothing found
-- Each quote carries its window (today / 1 / 3 / 7 / 14 / 30 / 60 / 90 / 180 / 365 days / older), market(s),
-- district, state, date and source. Prices are Rs per quintal as reported (the app converts units).

create or replace function private.age_window(d date)
returns text language sql immutable as $$
  select case when d is null then null
    when current_date - d <= 0 then 'today' when current_date - d <= 1 then '1d' when current_date - d <= 3 then '3d'
    when current_date - d <= 7 then '7d' when current_date - d <= 14 then '14d' when current_date - d <= 30 then '30d'
    when current_date - d <= 60 then '60d' when current_date - d <= 90 then '90d' when current_date - d <= 180 then '180d'
    when current_date - d <= 365 then '365d' else 'older' end;
$$;

-- as deployed (read back from the database after the performance fix: 8.1 s -> 0.33 s for Paddy)
CREATE OR REPLACE FUNCTION public.price_discovery(p_crop text, p_variety_key text DEFAULT NULL::text, p_lgd text DEFAULT NULL::text, p_market_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare
  names text[];
  near_lgd text[];
  out jsonb := '[]'::jsonb;
  r record;
begin
  if p_crop is null then return jsonb_build_object('best', 'I', 'quotes', '[]'::jsonb); end if;
  if p_variety_key is not null then
    -- distinct spellings first, then one variety_key() call per spelling (not per row)
    with v as materialized (select distinct variety v from public.mandi_prices where crop = p_crop
                            union select distinct variety from public.price_history_summary where crop = p_crop)
    select array_agg(v) into names from v where public.variety_key(p_crop, v) = p_variety_key;
    names := coalesce(names, '{}');
  end if;
  select array_agg(distinct l2.district_lgd) into near_lgd
    from public.geo_district_lineage l1 join public.geo_district_lineage l2 on l2.old_district = l1.old_district
   where l1.district_lgd = p_lgd and l2.district_lgd <> p_lgd;

  create temp table if not exists _q (d date, market text, district text, lgd text, market_id text, mn numeric, mx numeric, md numeric) on commit drop;
  delete from _q where true;
  -- market id / district once per distinct (market, district), not once per row (the view did it per row: 8 s for Paddy)
  create temp table if not exists _all (d date, market text, district text, variety text, mn numeric, mx numeric, md numeric) on commit drop;
  delete from _all where true;
  insert into _all select c.arrival_date, c.market, c.district, c.variety, c.min_price, c.max_price, c.modal_price
    from public.mandi_prices_clean c where c.crop = p_crop and c.modal_price >= 100 and c.arrival_date >= current_date - 365;
  create temp table if not exists _mk (market text, district text, market_id text, lgd text) on commit drop;
  delete from _mk where true;
  insert into _mk select x.market, x.district, x.id, m.district_lgd
    from (select distinct market, district, public.market_id_of(market, district) id from _all) x left join public.markets m on m.id = x.id;
  insert into _q
  select a.d, a.market, a.district, k.lgd, k.market_id, a.mn, a.mx, a.md
  from _all a left join _mk k on k.market = a.market and k.district is not distinct from a.district
  where (p_variety_key is null or a.variety = any(names));

  for r in
    with scoped as (
      select 'A' lvl, * from _q where d >= current_date - 3
        and ((p_market_id is not null and market_id = p_market_id) or (p_market_id is null and lgd = p_lgd))
      union all select 'B', * from _q where lgd = p_lgd
      union all select 'C', * from _q where lgd = any(near_lgd) and d >= current_date - 30
      union all select 'D', * from _q where (lgd is distinct from p_lgd) and not (lgd = any(coalesce(near_lgd, '{}'))) and d >= current_date - 30),
    latest as (select lvl, max(d) d from scoped group by lvl)
    select s.lvl, s.d, percentile_cont(0.5) within group (order by s.md) md, min(s.mn) mn, max(s.mx) mx,
           count(distinct s.market) n, array_agg(distinct s.market) markets, array_agg(distinct s.district) districts,
           (array_agg(s.lgd order by s.md))[1] lgd
    from scoped s join latest l on l.lvl = s.lvl and l.d = s.d group by s.lvl, s.d order by s.lvl
  loop
    if r.lvl = 'B' and exists (select 1 from jsonb_array_elements(out) e where e->>'level' = 'A') then continue; end if;
    out := out || jsonb_build_object('level', r.lvl, 'date', r.d, 'window', private.age_window(r.d), 'modal', round(r.md),
      'min', r.mn, 'max', r.mx, 'markets', to_jsonb(r.markets), 'districts', to_jsonb(r.districts), 'lgd', r.lgd,
      'n_markets', r.n, 'state', 'Andhra Pradesh', 'source', 'agmarknet_datagov', 'unit', 'quintal',
      'scope', case when p_variety_key is null then 'all_varieties' else 'variety' end);
  end loop;

  if p_variety_key is not null and not exists (select 1 from jsonb_array_elements(out) e where e->>'level' = 'D') then
    for r in select rp.state, rp.market, rp.district, rp.arrival_date d, rp.modal_price md, rp.min_price mn, rp.max_price mx
             from public.reference_prices rp
             where rp.crop = p_crop and rp.variety_key = p_variety_key and rp.arrival_date >= current_date - 30 and rp.modal_price > 0
             order by rp.arrival_date desc, rp.modal_price limit 1 loop
      out := out || jsonb_build_object('level', 'D', 'date', r.d, 'window', private.age_window(r.d), 'modal', round(r.md), 'min', r.mn,
        'max', r.mx, 'markets', jsonb_build_array(r.market), 'districts', jsonb_build_array(r.district), 'n_markets', 1,
        'state', r.state, 'source', 'agmarknet_datagov_allindia', 'unit', 'quintal', 'scope', 'variety');
    end loop;
  end if;

  if p_variety_key is not null then
    for r in
      select * from (
        select m.arrival_date d, m.market, m.district, m.modal_price md, m.min_price mn, m.max_price mx, 'agmarknet_datagov' src
        from public.mandi_prices m where m.crop = p_crop and m.variety = any(names) and m.modal_price >= 100
        union all
        select h.last_date, h.market, h.district, h.last_modal, h.last_min, h.last_max, 'agmarknet_archive'
        from public.price_history_summary h where h.crop = p_crop and h.variety = any(names) and h.last_modal >= 100) x
      order by d desc, md limit 1 loop
      out := out || jsonb_build_object('level', 'F', 'kind', 'last', 'date', r.d, 'window', private.age_window(r.d), 'modal', round(r.md),
        'min', r.mn, 'max', r.mx, 'markets', jsonb_build_array(r.market), 'districts', jsonb_build_array(r.district), 'n_markets', 1,
        'state', 'Andhra Pradesh', 'source', r.src, 'unit', 'quintal', 'scope', 'variety');
    end loop;
    for r in
      select m.arrival_date d, m.market, m.district, m.modal_price md
      from public.mandi_prices m
      where m.crop = p_crop and m.variety = any(names) and m.modal_price >= 100
        and m.arrival_date < current_date - 300 and extract(month from m.arrival_date) = extract(month from current_date)
      order by m.arrival_date desc limit 1 loop
      out := out || jsonb_build_object('level', 'F', 'kind', 'previous_season', 'date', r.d, 'window', private.age_window(r.d),
        'modal', round(r.md), 'markets', jsonb_build_array(r.market), 'districts', jsonb_build_array(r.district), 'n_markets', 1,
        'state', 'Andhra Pradesh', 'source', 'agmarknet_datagov', 'unit', 'quintal', 'scope', 'variety');
    end loop;
  end if;

  if p_variety_key is not null then
    for r in
      with c as (select a.d, a.market, a.md, k.lgd from _all a left join _mk k on k.market = a.market and k.district is not distinct from a.district
                 where a.d >= current_date - 7),
      pick as (select case when exists (select 1 from c where lgd = p_lgd) then 'district' else 'state' end sc)
      select (select sc from pick) sc, max(d) d, percentile_cont(0.5) within group (order by md) md, count(distinct market) n
      from c where (select sc from pick) = 'state' or lgd = p_lgd having count(*) > 0 loop
      out := out || jsonb_build_object('level', 'H', 'date', r.d, 'window', private.age_window(r.d), 'modal', round(r.md),
        'n_markets', r.n, 'state', 'Andhra Pradesh', 'scope', 'all_varieties', 'area', r.sc, 'source', 'agmarknet_datagov', 'unit', 'quintal');
    end loop;
  end if;

  return jsonb_build_object(
    'crop', p_crop, 'variety_key', p_variety_key, 'lgd', p_lgd, 'market_id', p_market_id, 'as_of', current_date,
    'best', coalesce((select e->>'level' from jsonb_array_elements(out) e where e->>'level' <> 'H' order by e->>'level' limit 1), 'I'),
    'quotes', out);
end $function$
;
grant execute on function public.price_discovery(text, text, text, text) to anon, authenticated;
