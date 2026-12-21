-- Prompt 3 part 3: series map, JSON extras, daily roll (rolling refresh + history seeding), health, signals RPC, schedule,
-- private archive bucket. Applied after external_ingest.sql.

create table if not exists public.crop_series_map (crop text not null, kind text not null, series text not null, primary key (crop, kind, series));
alter table public.crop_series_map enable row level security;
create policy "csm read" on public.crop_series_map for select to anon, authenticated using (true);
grant select on public.crop_series_map to anon, authenticated;

-- relevance + series map arrive in the CI JSON (pipeline/relevance.py is the single source)
create or replace function private.ext_json_extras(j jsonb) returns int language plpgsql as $$
declare n int := 0;
begin
  if j ? 'relevance' then
    insert into public.crop_feature_relevance (crop, feature_group, basis)
    select x->>0, x->>1, x->>2 from jsonb_array_elements(j->'relevance') x
    on conflict (crop, feature_group) do update set basis = excluded.basis where crop_feature_relevance.basis <> excluded.basis;
    get diagnostics n = row_count;
  end if;
  if j ? 'series_map' then
    insert into public.crop_series_map (crop, kind, series) select x->>0, x->>1, x->>2 from jsonb_array_elements(j->'series_map') x on conflict do nothing;
  end if;
  return n;
end $$;
do $$ declare f text; begin
  f := pg_get_functiondef('private.ext_ingest(text,integer,text,text,integer)'::regprocedure);
  if position('ext_json_extras' in f) = 0 then
    f := replace(f, $x$    pub := coalesce((j->>'published_at')::timestamptz, now());$x$,
                    $x$    pub := coalesce((j->>'published_at')::timestamptz, now());
    n := n + private.ext_json_extras(j);$x$);
    if position('ext_json_extras' in f) = 0 then raise exception 'patch failed'; end if;
    execute f;
  end if;
end $$;

-- daily: rolling refresh tasks (recent months / days are re-fetched to pick up new releases and revisions) and history
-- tasks for any new place; history requests are spaced out to stay inside the providers' free limits
create or replace function private.ext_roll() returns void language plpgsql security definer set search_path = public, private as $$
declare p record; y int; m date; k int := 0; codes text; w date;
begin
  -- weather history: one task per place-year, six minutes apart (Open-Meteo free limit ~10k weighted calls/day)
  for p in select geo from public.weather_places where kind in ('district', 'region') loop
    for y in 2016 .. extract(year from current_date)::int loop
      insert into private.ext_tasks (source_id, task_key, params, priority, next_try)
      values ('openmeteo_archive', p.geo || '|' || y, jsonb_build_object('geo', p.geo, 'from', make_date(y, 1, 1),
              'to', least(make_date(y, 12, 31), current_date - 6)), 7, now() + (k * interval '6 minutes'))
      on conflict do nothing;
      if found then k := k + 1; end if;
    end loop;
    -- rolling last 30 observed days (replaces forecasts with observations)
    insert into private.ext_tasks (source_id, task_key, params, priority)
    values ('openmeteo_archive', 'roll|' || p.geo, jsonb_build_object('geo', p.geo, 'from', current_date - 36, 'to', current_date - 6), 3)
    on conflict (source_id, task_key) do update set params = excluded.params, status = 'todo', tries = 0, next_try = now()
      where private.ext_tasks.status in ('done', 'failed');
  end loop;
  -- NDVI: 160-day windows (10 composites) per old district, both bands; then the latest window re-fetched daily
  for p in select geo from public.weather_places where kind = 'district' loop
    w := date '2016-01-01';
    while w < current_date loop
      insert into private.ext_tasks (source_id, task_key, params, priority, next_try)
      select 'modis_ndvi', p.geo || '|' || b || '|' || w,
             jsonb_build_object('geo', p.geo, 'band', b, 'start', 'A' || to_char(w, 'YYYYDDD'), 'end', 'A' || to_char(least(w + 159, current_date), 'YYYYDDD')),
             case when w > current_date - 160 then 3 else 8 end, now() + (k * interval '20 seconds')
      from unnest(array['250m_16_days_NDVI', '250m_16_days_pixel_reliability']) b
      on conflict (source_id, task_key) do update set status = 'todo', tries = 0, next_try = now()
        where private.ext_tasks.priority = 3 and private.ext_tasks.status in ('done', 'failed') and private.ext_tasks.updated_at < now() - interval '1 day';
      k := k + 1;
      w := w + 160;
    end loop;
  end loop;
  -- Comtrade: one task per month 2016-01 .. last month; the latest six months re-fetched every 5 days (late releases, revisions)
  select string_agg(distinct hs_code, ',' order by hs_code) into codes from public.hs_codes;
  m := date '2016-01-01';
  while m < date_trunc('month', current_date) loop
    insert into private.ext_tasks (source_id, task_key, params, priority)
    values ('comtrade_india', to_char(m, 'YYYYMM'), jsonb_build_object('periods', to_char(m, 'YYYYMM'), 'codes', codes),
            case when m >= date_trunc('month', current_date) - interval '6 months' then 3 else 6 end)
    on conflict (source_id, task_key) do update set params = excluded.params, status = 'todo', tries = 0, next_try = now()
      where m >= date_trunc('month', current_date) - interval '6 months' and private.ext_tasks.status in ('done', 'failed')
        and private.ext_tasks.updated_at < now() - interval '5 days';
    m := m + interval '1 month';
  end loop;
  -- district production (APY): first pages; next pages chain themselves; re-checked monthly
  insert into private.ext_tasks (source_id, task_key, params, priority)
  select 'apy_datagov', s || '|0', jsonb_build_object('state', s, 'offset', 0), 4 from unnest(array['Andhra Pradesh', 'Telangana']) s
  on conflict (source_id, task_key) do update set status = 'todo', tries = 0, next_try = now()
    where private.ext_tasks.status in ('done', 'failed') and private.ext_tasks.updated_at < now() - interval '30 days';
  -- one-off history: ECB rates from 2016
  insert into private.ext_tasks (source_id, task_key, params, priority) values ('frankfurter_ecb', 'history', '{"from": "2016-01-01"}', 4) on conflict do nothing;
end $$;

-- health: stale feeds (no success within freshness_max), counts of failed work items; read by the admin page
create or replace function private.ext_health() returns void language plpgsql security definer set search_path = public, private as $$
begin
  update public.ext_sources set status = 'stale'
  where status = 'ok' and freshness_max is not null and last_success is not null and last_success < now() - freshness_max;
  update public.ext_sources s set note = regexp_replace(coalesce(note, ''), ' \[tasks:[^\]]*\]', '') || ' [tasks: ' || t.done || ' done, ' || t.todo || ' to do, ' || t.failed || ' failed]'
  from (select source_id, count(*) filter (where status = 'done') done, count(*) filter (where status in ('todo', 'queued')) todo,
               count(*) filter (where status = 'failed') failed from private.ext_tasks group by 1) t
  where t.source_id = s.id;
end $$;

-- the scheduler step also runs the health check every 10 minutes
create or replace function private.ext_tick() returns void language plpgsql security definer set search_path = public, private as $$
begin
  perform private.ext_step(6);
  if extract(minute from now())::int % 10 = 0 then perform private.ext_health(); end if;
end $$;

-- ---------- farmer signals: verified facts only, at most three, weather in the farmer's own district first ----------
create or replace function public.market_signals(p_crop text, p_district text default null)
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare out jsonb := '[]'; r record; a numeric; b numeric; d0 date; d1 date; ser text;
begin
  if p_district is not null then
    select w.day, w.rain, w.issued_at into r from public.weather_daily w
    where w.geo = 'D:' || p_district and w.is_forecast and w.day between current_date and current_date + 6 and w.rain >= 64.5
    order by w.rain desc limit 1;
    if found then
      out := out || jsonb_build_object('key', 'sig_heavy_rain', 'params', jsonb_build_object('mm', round(r.rain::numeric), 'day', to_char(r.day, 'DD Mon')),
                                       'source', 'Open-Meteo forecast (IMD heavy rain = 64.5 mm/day)', 'as_of', to_char(r.issued_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI'));
    end if;
    select max(w.tmax) t, count(*) filter (where w.tmax >= 40) n, max(w.issued_at) iss into r from public.weather_daily w
    where w.geo = 'D:' || p_district and w.is_forecast and w.day between current_date and current_date + 6;
    if r.n >= 2 then
      out := out || jsonb_build_object('key', 'sig_heat', 'params', jsonb_build_object('t', round(r.t::numeric)), 'source', 'Open-Meteo forecast',
                                       'as_of', to_char(r.iss at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI'));
    end if;
  end if;
  for r in select * from public.trade_policy where commodity = p_crop and verification <> 'unverified' and status in ('announced', 'approved', 'active')
           and coalesce(effective, announced) >= current_date - 60 order by coalesce(effective, announced) desc limit 1 loop
    out := out || jsonb_build_object('key', 'sig_policy', 'params', jsonb_build_object('measure', replace(r.measure, '_', ' '), 'prev', r.prev_value, 'new', r.new_value,
                                     'unit', r.unit, 'date', to_char(coalesce(r.effective, r.announced), 'DD Mon YYYY')),
                                     'source', coalesce(r.notification_id, 'official notification'), 'as_of', coalesce(r.announced, r.effective)::text, 'url', r.source_url);
  end loop;
  for r in select * from public.ext_events where verification in ('official', 'admin_verified') and p_crop = any(commodities)
           and published_at > now() - interval '14 days' and status not in ('withdrawn', 'expired') order by published_at desc limit 1 loop
    out := out || jsonb_build_object('key', 'sig_official', 'params', jsonb_build_object('title', left(r.title, 140)),
                                     'source', 'Press Information Bureau', 'as_of', to_char(r.published_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), 'url', r.url);
  end loop;
  select series into ser from public.crop_series_map where crop = p_crop and kind = 'psd' limit 1;
  if ser is not null then
    select o.value, o.obs_date into a, d1 from public.ext_observations o where o.source_id = 'usda_psd' and o.indicator = 'psd_production'
      and o.commodity = ser and o.geo = 'IN' and o.obs_date <= make_date(extract(year from current_date)::int, 1, 1) order by o.obs_date desc limit 1;
    select o.value into b from public.ext_observations o where o.source_id = 'usda_psd' and o.indicator = 'psd_production'
      and o.commodity = ser and o.geo = 'IN' and o.obs_date = d1 - interval '1 year';
    if a is not null and b is not null and b > 0 and abs(a / b - 1) >= 0.05 then
      out := out || jsonb_build_object('key', case when a < b then 'sig_prod_down' else 'sig_prod_up' end,
                                       'params', jsonb_build_object('pct', round(abs(a / b - 1) * 100, 1), 'year', extract(year from d1)::int || '-' || right((extract(year from d1)::int + 1)::text, 2)),
                                       'source', 'USDA FAS PSD (marketing year estimate)', 'as_of', d1::text);
    end if;
  end if;
  select series into ser from public.crop_series_map where crop = p_crop and kind = 'intl' limit 1;
  if ser is not null then
    select o.value, o.obs_date into a, d1 from public.ext_observations o where o.source_id = 'worldbank_pink' and o.indicator in ('wb_price', 'wb_price_oil')
      and o.commodity = ser order by (o.indicator = 'wb_price') desc, o.obs_date desc limit 1;
    select o.value into b from public.ext_observations o where o.source_id = 'worldbank_pink' and o.indicator in ('wb_price', 'wb_price_oil')
      and o.commodity = ser and o.obs_date = d1 - interval '1 month' order by (o.indicator = 'wb_price') desc limit 1;
    if a is not null and b is not null and b > 0 and abs(a / b - 1) >= 0.03 and d1 >= current_date - 75 then
      out := out || jsonb_build_object('key', case when a > b then 'sig_intl_up' else 'sig_intl_down' end,
                                       'params', jsonb_build_object('series', ser, 'pct', round(abs(a / b - 1) * 100, 1), 'month', to_char(d1, 'Mon YYYY')),
                                       'source', 'World Bank Pink Sheet', 'as_of', d1::text);
    end if;
  end if;
  if exists (select 1 from public.crop_feature_relevance where crop = p_crop and feature_group = 'fx') then
    select o.value, o.obs_date into a, d1 from public.ext_observations o where o.source_id = 'frankfurter_ecb' and o.indicator = 'fx_inr_per_usd' order by o.obs_date desc limit 1;
    select o.value into b from public.ext_observations o where o.source_id = 'frankfurter_ecb' and o.indicator = 'fx_inr_per_usd' and o.obs_date <= d1 - 30 order by o.obs_date desc limit 1;
    if a is not null and b is not null and b > 0 and abs(a / b - 1) >= 0.02 and d1 >= current_date - 7 then
      out := out || jsonb_build_object('key', case when a > b then 'sig_fx_weak' else 'sig_fx_strong' end, 'params', jsonb_build_object('pct', round(abs(a / b - 1) * 100, 1)),
                                       'source', 'European Central Bank reference rates', 'as_of', d1::text);
    end if;
  end if;
  return (select coalesce(jsonb_agg(e), '[]') from (select e from jsonb_array_elements(out) e limit 3) z);
end $$;
grant execute on function public.market_signals(text, text) to anon, authenticated;

-- private bucket for compressed archives (service role only: no anon/authenticated policies)
insert into storage.buckets (id, name, public, file_size_limit) values ('archives', 'archives', false, 52428800) on conflict (id) do nothing;

-- schedule: scheduler every minute, roll once a day
select cron.schedule('ext-scheduler', '* * * * *', $$select private.ext_tick()$$);
select cron.schedule('ext-roll', '20 0 * * *', $$select private.ext_roll()$$);
