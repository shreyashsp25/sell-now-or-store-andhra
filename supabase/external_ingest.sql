-- Prompt 3 part 2: scheduler, request builder, ingest dispatcher, event classifier, signals RPC. Applied after
-- external_intelligence.sql. All requests go through pg_net and private.fetch_queue (kind 'ext'), processed by the existing
-- private.process_responses every minute.

-- ---------- NDVI staging (MODIS MOD13Q1, 250 m, 16-day; 5 x 5 km window around each place) ----------
create table if not exists private.ndvi_stage (geo text not null, day date not null, ndvi int[], reliab int[], primary key (geo, day));
create or replace function private.ndvi_combine(p_geo text) returns int language plpgsql as $$
declare r record; med numeric; usable numeric; n int := 0;
begin
  for r in select * from private.ndvi_stage where geo = p_geo and ndvi is not null and reliab is not null loop
    select percentile_cont(0.5) within group (order by nv) / 10000.0, count(*)::numeric / greatest(cardinality(r.ndvi), 1)
      into med, usable
    from (select r.ndvi[k] nv from generate_subscripts(r.ndvi, 1) k where r.reliab[k] in (0, 1) and r.ndvi[k] between -2000 and 10000) z;
    if med is not null and usable >= 0.2 then                -- at least 20% clear pixels, else no value (not zero)
      perform private.ext_put('modis_ndvi', 'ndvi', '', p_geo, 'S', r.day, round(med, 4), 'NDVI (-1..1)', null, null, now(),
                              case when usable < 0.5 then 'estimate' else 'valid' end);
      perform private.ext_put('modis_ndvi', 'ndvi_clear_share', '', p_geo, 'S', r.day, round(usable, 3), 'share of pixels', null, null, now());
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------- event classification (deterministic keywords; status words decide proposed / announced / withdrawn ...) ----------
create or replace function private.ext_classify(t text, out commodities text[], out event_type text, out status text,
                                                out exposure text[], out states text[], out countries text[])
language plpgsql immutable as $$
declare l text := ' ' || lower(coalesce(t, '')) || ' ';
begin
  select coalesce(array_agg(distinct c), '{}') into commodities from (values
    ('Onion', '\monions?\M'), ('Tomato', '\mtomato(es)?\M'), ('Paddy', '\mpaddy\M'), ('Rice', '\m(rice|basmati)\M'),
    ('Wheat', '\mwheat\M'), ('Cotton', '\mcotton\M'), ('Dry Chillies', '\mchill?i(es)?\M'), ('Turmeric', '\mturmeric\M'),
    ('Maize', '\m(maize|corn)\M'), ('Groundnut', '\m(groundnuts?|peanuts?)\M'), ('Mango', '\mmangoe?s?\M'),
    ('Cashew', '\mcashews?\M'), ('Sugar', '\msugar(cane)?\M'), ('Red Gram', '\m(tur|arhar|pigeon ?peas?|red ?gram)\M'),
    ('Black Gram', '\m(urad|black ?gram)\M'), ('Green Gram', '\m(moong|green ?gram)\M'), ('Bengal Gram', '\m(chana|chickpeas?|bengal ?gram)\M'),
    ('Edible oil', '\m(edible oils?|palm oil|soy(bean)? oil|sunflower oil)\M'), ('Coconut', '\m(coconuts?|copra)\M'),
    ('Banana', '\mbananas?\M'), ('Potato', '\mpotato(es)?\M'), ('Tobacco', '\mtobacco\M'), ('Coffee', '\mcoffee\M'),
    ('Soyabean', '\msoya?beans?\M'), ('Pulses', '\mpulses\M'), ('Fertiliser', '\m(fertili[sz]ers?|urea|dap)\M')) v(c, rx)
  where l ~ rx;
  event_type := case
    when l ~ '\mexport(s|ing)? ?(ban|prohibit)|ban(s|ned)? (on )?(the )?exports?' then 'export_ban'
    when l ~ 'minimum export price|\mmep\M' then 'mep'
    when l ~ 'export dut(y|ies)' then 'export_duty'
    when l ~ '(import|customs) dut(y|ies)|tariffs?' then 'import_duty'
    when l ~ 'import (ban|restriction)|ban(s|ned)? (on )?imports?' then 'import_ban'
    when l ~ 'stock limits?|stockholding' then 'stock_limit'
    when l ~ '\mmsp\M|minimum support price' then 'msp'
    when l ~ 'procure(ment|s|d)' then 'procurement'
    when l ~ 'buffer stock|omss|open market sale' then 'stock_release'
    when l ~ '\mcyclon' then 'cyclone'
    when l ~ '\mflood' then 'flood'
    when l ~ '\mdrought|deficient (rain|monsoon)' then 'drought'
    when l ~ 'heat ?wave' then 'heatwave'
    when l ~ 'cold ?wave' then 'coldwave'
    when l ~ 'hail' then 'hailstorm'
    when l ~ '\m(pest|locust|whitefly|pink bollworm|fall armyworm|blight|thrips|disease outbreak)' then 'pest'
    when l ~ '\m(strike|protest|bandh|agitation)' then 'protest_strike'
    when l ~ '\m(port|shipping|freight|red sea|container)' then 'shipping'
    when l ~ '\msanction' then 'sanctions'
    when l ~ '\m(diesel|petrol|fuel price)' then 'fuel'
    when l ~ '\mmonsoon' then 'monsoon'
    when l ~ '\mexports?\M' then 'exports'
    when l ~ '\mimports?\M' then 'imports'
    else 'general' end;
  status := case
    when l ~ '\m(withdraws?|withdrawn|revok|lifts?|lifted|scrap|rolls? back|removes?)\M' then 'withdrawn'
    when l ~ '\m(rumou?rs?|unconfirmed|reportedly)\M' then 'rumour'
    when l ~ '\m(opinion|explainer|analysis|view:|column)\M' then 'opinion'
    when l ~ '\m(propos|consider|mulls?|likely to|may |plans? to|draft|weighs?|seeks?)' then 'proposed'
    when l ~ '\m(extends?|extended|continues?)\M' then 'active'
    when l ~ '\m(impos|bans?|banned|announc|notif|hikes?|cuts?|raises?|approv|fixes|sets|increases?|reduces?)' then 'announced'
    else 'reported' end;
  exposure := array_remove(array[
    case when event_type in ('cyclone', 'flood', 'drought', 'heatwave', 'coldwave', 'hailstorm', 'pest', 'monsoon') then 'supply' end,
    case when event_type in ('export_ban', 'export_duty', 'mep', 'import_duty', 'import_ban', 'exports', 'imports', 'sanctions') then 'trade' end,
    case when event_type in ('procurement', 'msp', 'stock_limit', 'stock_release') then 'demand' end,
    case when event_type in ('shipping', 'protest_strike', 'fuel', 'cyclone', 'flood') then 'transport' end,
    case when event_type in ('fuel') or 'Fertiliser' = any(commodities) then 'cost' end], null);
  states := array_remove(array[case when l ~ 'andhra' then 'Andhra Pradesh' end, case when l ~ 'telangana' then 'Telangana' end,
                               case when l ~ 'karnataka' then 'Karnataka' end, case when l ~ 'tamil nadu' then 'Tamil Nadu' end,
                               case when l ~ 'odisha' then 'Odisha' end, case when l ~ 'maharashtra' then 'Maharashtra' end], null);
  countries := array_remove(array[case when l ~ '\m(india|indian)\M' then 'India' end, case when l ~ 'bangladesh' then 'Bangladesh' end,
                                  case when l ~ '\m(china|chinese)\M' then 'China' end, case when l ~ '\m(uae|dubai)\M' then 'UAE' end,
                                  case when l ~ 'vietnam|viet nam' then 'Vietnam' end, case when l ~ 'thailand' then 'Thailand' end,
                                  case when l ~ 'sri lanka' then 'Sri Lanka' end, case when l ~ '\m(us|usa|united states)\M' then 'USA' end,
                                  case when l ~ 'pakistan' then 'Pakistan' end, case when l ~ 'russia|ukraine' then 'Russia/Ukraine' end], null);
end $$;

create or replace function private.ext_title_key(t text) returns text language sql immutable as $$
  select left(regexp_replace(lower(regexp_replace(coalesce(t, ''), '\s+[-|]\s+[^-|]{2,40}$', '')), '[^a-z0-9]+', '', 'g'), 90)
$$;

-- insert one event with syndication dedupe: the same story within 3 days only adds a supporting URL
create or replace function private.ext_add_event(p_source text, p_kind text, p_title text, p_url text, p_published timestamptz,
                                                 p_verification text default 'unverified') returns int
language plpgsql as $$
declare c record; k text := private.ext_title_key(p_title); h text := md5(p_url); hit bigint;
begin
  if p_title is null or p_url is null or length(k) < 12 then return 0; end if;
  if exists (select 1 from public.ext_events where url_hash = h) then return 0; end if;
  select id into hit from public.ext_events where title_key = k and coalesce(published_at, now()) > coalesce(p_published, now()) - interval '3 days' limit 1;
  if hit is not null then
    update public.ext_events set dup_count = dup_count + 1, supporting_urls = (supporting_urls || p_url)[1:20] where id = hit;
    return 0;
  end if;
  c := private.ext_classify(p_title);
  if p_kind = 'news' and c.event_type = 'general' and cardinality(c.commodities) = 0 then return 0; end if;   -- not about farming
  insert into public.ext_events (source_id, kind, event_type, title, url, url_hash, title_key, published_at, status, verification,
                                 commodities, countries, states, exposure)
  values (p_source, case when c.event_type in ('cyclone', 'flood', 'heatwave', 'coldwave', 'hailstorm') then 'disaster_warning'
                         when c.event_type = 'pest' then 'pest' else p_kind end,
          c.event_type, left(p_title, 400), p_url, h, k, p_published,
          case when p_verification = 'official' and c.status in ('reported', 'rumour', 'opinion') then 'announced' else c.status end,
          p_verification, c.commodities, c.countries, c.states, c.exposure)
  on conflict (url_hash) do nothing;
  return 1;
end $$;

-- ---------- observation upsert helper ----------
create or replace function private.ext_put(p_source text, p_ind text, p_comm text, p_geo text, p_period text, p_date date,
                                           p_value numeric, p_unit text, p_vorig numeric default null, p_uorig text default null,
                                           p_pub timestamptz default null, p_status text default 'valid') returns int
language plpgsql as $$
begin
  if p_date is null or p_value is null then return 0; end if;            -- missing is not zero: nothing stored
  insert into public.ext_observations as o (source_id, indicator, commodity, geo, period, obs_date, value, unit, value_orig, unit_orig, published_at, status)
  values (p_source, p_ind, coalesce(p_comm, ''), coalesce(p_geo, ''), p_period, p_date, p_value, p_unit, coalesce(p_vorig, p_value), coalesce(p_uorig, p_unit), p_pub, p_status)
  on conflict (source_id, indicator, commodity, geo, obs_date) do update
    set value = excluded.value, unit = excluded.unit, value_orig = excluded.value_orig, unit_orig = excluded.unit_orig,
        published_at = coalesce(excluded.published_at, o.published_at), ingested_at = now(), status = excluded.status
    where (o.value, o.unit) is distinct from (excluded.value, excluded.unit);
  return 1;
end $$;

-- ---------- request builder ----------
create or replace function private.ext_queue(p_source text, p_task text default '') returns void
language plpgsql security definer set search_path = public, private as $$
declare s public.ext_sources; t private.ext_tasks; url text; params jsonb := '{}'; rid bigint; vlat text; vlon text; d0 date; d1 date;
begin
  select * into s from public.ext_sources where id = p_source;
  if p_task <> '' then select * into t from private.ext_tasks where source_id = p_source and task_key = p_task; end if;
  case s.parser
  when 'openmeteo_fc' then
    select string_agg(lat::text, ',' order by geo), string_agg(lon::text, ',' order by geo) into vlat, vlon
    from public.weather_places where kind in ('district', 'district_new', 'region');
    url := 'https://api.open-meteo.com/v1/forecast';
    params := jsonb_build_object('latitude', vlat, 'longitude', vlon, 'timezone', 'Asia/Kolkata', 'forecast_days', '16',
      'current', 'temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,surface_pressure,cloud_cover',
      'daily', 'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,relative_humidity_2m_mean,wind_speed_10m_max,wind_direction_10m_dominant,et0_fao_evapotranspiration,shortwave_radiation_sum,soil_moisture_0_to_7cm_mean,soil_temperature_0_to_7cm_mean,cloud_cover_mean,surface_pressure_mean');
  when 'openmeteo_archive' then
    select p.lat::text, p.lon::text into vlat, vlon from public.weather_places p where p.geo = t.params->>'geo';
    url := 'https://archive-api.open-meteo.com/v1/archive';
    params := jsonb_build_object('latitude', vlat, 'longitude', vlon, 'timezone', 'Asia/Kolkata',
      'start_date', t.params->>'from', 'end_date', t.params->>'to',
      'daily', 'temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean,wind_speed_10m_max,wind_direction_10m_dominant,et0_fao_evapotranspiration,shortwave_radiation_sum,soil_moisture_0_to_7cm_mean,soil_temperature_0_to_7cm_mean,cloud_cover_mean,surface_pressure_mean');
  when 'frankfurter' then
    d0 := coalesce((t.params->>'from')::date, coalesce(s.last_observation, current_date - 10) - 5);
    url := 'https://api.frankfurter.app/' || d0 || '..';
    params := jsonb_build_object('from', 'EUR', 'to', 'INR,USD,CNY,GBP,JPY');
  when 'comtrade' then
    url := 'https://comtradeapi.un.org/public/v1/preview/C/M/HS';
    params := jsonb_build_object('reporterCode', '699', 'partnerCode', '0', 'flowCode', 'X,M',
      'period', t.params->>'periods', 'cmdCode', t.params->>'codes');
  when 'gdelt' then
    url := 'https://api.gdeltproject.org/api/v2/doc/doc';
    params := jsonb_build_object('query', t.params->>'query', 'mode', 'artlist', 'maxrecords', '75', 'format', 'json',
                                 'timespan', coalesce(t.params->>'timespan', '1d'), 'sort', 'datedesc');
  when 'pib_rss' then
    url := 'https://www.pib.gov.in/RssMain.aspx'; params := jsonb_build_object('ModId', '6', 'Lang', '1', 'Regid', '3');
  when 'fao_fpi' then
    url := 'https://www.fao.org/fileadmin/templates/worldfood/Reports_and_docs/Food_price_indices_data.csv';
  when 'modis_ndvi' then
    select p.lat::text, p.lon::text into vlat, vlon from public.weather_places p where p.geo = t.params->>'geo';
    url := 'https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset';
    params := jsonb_build_object('latitude', vlat, 'longitude', vlon, 'band', t.params->>'band', 'startDate', t.params->>'start',
                                 'endDate', t.params->>'end', 'kmAboveBelow', '2', 'kmLeftRight', '2');
  when 'apy' then
    url := 'https://api.data.gov.in/resource/35be999b-0208-4354-b557-f6ca9a5355de';
    params := jsonb_build_object('api-key', (select value from private.config where key = 'datagov_key'), 'format', 'json',
      'limit', '1000', 'offset', coalesce(t.params->>'offset', '0'), 'filters[state_name]', t.params->>'state');
  when 'ext_json' then
    url := s.endpoint;
  when 'geocode' then
    url := 'https://geocoding-api.open-meteo.com/v1/search';
    params := jsonb_build_object('name', t.params->>'q', 'count', '5', 'country_code', 'IN', 'format', 'json');
  else
    return;
  end case;
  select net.http_get(url := url, params := params, timeout_milliseconds := 120000) into rid;
  insert into private.fetch_queue (request_id, kind, day, ref) values (rid, 'ext', current_date, p_source || '|' || coalesce(p_task, ''));
  update public.ext_sources set last_attempt = now(),
         calls_today = case when calls_day = current_date then calls_today + 1 else 1 end, calls_day = current_date where id = p_source;
  if p_task <> '' then
    update private.ext_tasks set status = 'queued', tries = tries + 1, updated_at = now() where source_id = p_source and task_key = p_task;
  end if;
end $$;

-- ---------- scheduler: due sources, then queued work items; GDELT at most one request a minute ----------
create or replace function private.ext_step(max_new int default 6) returns void
language plpgsql security definer set search_path = public, private as $$
declare s record; t record; n int := 0;
begin
  -- release items stuck in 'queued' (no response came back)
  update private.ext_tasks e set status = case when tries >= 6 then 'failed' else 'todo' end, updated_at = now()
  where status = 'queued' and updated_at < now() - interval '20 minutes'
    and not exists (select 1 from private.fetch_queue f where f.kind = 'ext' and f.ref = e.source_id || '|' || e.task_key);
  -- periodic sources (no task list, or a 'repeat' task list rotated each run)
  for s in select * from public.ext_sources where enabled and access = 'pg_net' and next_run <= now() order by next_run limit max_new loop
    if exists (select 1 from private.ext_tasks where source_id = s.id and status = 'repeat') then
      select * into t from private.ext_tasks where source_id = s.id and status = 'repeat' order by updated_at limit 1;
      perform private.ext_queue(s.id, t.task_key);
      update private.ext_tasks set status = 'repeat' where source_id = s.id and task_key = t.task_key;   -- stays in rotation
      update public.ext_sources set next_run = now() + s.refresh / greatest(1, (select count(*) from private.ext_tasks where source_id = s.id and status = 'repeat'))
      where id = s.id;
    elsif s.parser not in ('openmeteo_archive', 'modis_ndvi', 'apy', 'geocode') then
      perform private.ext_queue(s.id, '');
      update public.ext_sources set next_run = now() + s.refresh where id = s.id;
    else
      update public.ext_sources set next_run = now() + s.refresh where id = s.id;
    end if;
    n := n + 1;
  end loop;
  -- one-off / backfill work items, oldest-priority first, a few per minute, never blocking the periodic ones above
  for t in select e.* from private.ext_tasks e join public.ext_sources s on s.id = e.source_id
           where e.status = 'todo' and e.next_try <= now() and s.enabled and s.parser <> 'gdelt'
           order by e.priority, e.task_key limit greatest(0, max_new - n) loop
    perform private.ext_queue(t.source_id, t.task_key);
  end loop;
  -- policies past their expiry date are kept but marked expired
  update public.trade_policy set status = 'expired' where status in ('announced', 'approved', 'active') and expiry is not null and expiry < current_date;
end $$;

-- ---------- ingest dispatcher ----------
create or replace function private.ext_ingest(p_ref text, p_status int, p_content text, p_err text, p_ms int) returns void
language plpgsql security definer set search_path = public, private as $$
declare src text := split_part(p_ref, '|', 1); task text := split_part(p_ref, '|', 2); s public.ext_sources; t private.ext_tasks;
        j jsonb; x jsonb; r record; n int := 0; i int; d date; latest date; pub timestamptz := now(); xmlv xml; arr jsonb; nloc int;
        g text; v jsonb;
begin
  select * into s from public.ext_sources where id = src;
  if task <> '' then select * into t from private.ext_tasks where source_id = src and task_key = task; end if;
  if p_status is distinct from 200 then
    update public.ext_sources set fail_count = fail_count + 1, last_error = left(coalesce(p_status::text, '') || ' ' || coalesce(p_err, left(p_content, 200), ''), 300),
           status = case when fail_count + 1 >= 3 then 'failing' else status end,
           next_run = now() + case when p_status = 429 then greatest(coalesce(refresh, interval '1 hour'), interval '1 hour')
                                   else least(coalesce(refresh, interval '1 hour') * power(2, least(fail_count, 5)), interval '1 day') end
    where id = src;
    if task <> '' then
      update private.ext_tasks set status = case when status = 'repeat' then 'repeat' when tries >= 6 then 'failed' else 'todo' end,
             next_try = now() + case when p_status = 429 then interval '30 minutes' else interval '10 minutes' * greatest(tries, 1) end,
             note = left(coalesce(p_status::text, '') || ' ' || coalesce(p_err, ''), 200), updated_at = now()
      where source_id = src and task_key = task;
    end if;
    insert into private.fetch_log(kind, day, status, error, provider_id, response_ms) values ('ext', current_date, p_status, left(coalesce(p_err, p_content, 'failed'), 300), src, p_ms);
    return;
  end if;

  case s.parser
  when 'openmeteo_fc' then
    j := p_content::jsonb;
    if jsonb_typeof(j) = 'object' then j := jsonb_build_array(j); end if;
    nloc := jsonb_array_length(j);
    for r in select p.geo, row_number() over (order by p.geo) - 1 as k from public.weather_places p where kind in ('district', 'district_new', 'region') loop
      exit when r.k >= nloc;
      x := j -> r.k::int;
      if x->'daily' is null then raise exception 'schema change: no daily block'; end if;
      for i in 0 .. jsonb_array_length(x->'daily'->'time') - 1 loop
        d := (x->'daily'->'time'->>i)::date;
        insert into public.weather_daily as w (geo, day, is_forecast, issued_at, source, tmax, tmin, rain, rain_prob, rh, wind, wind_dir, et0, rad, soil_moist, soil_temp, cloud, pressure)
        values (r.geo, d, d >= current_date, now(), 'open-meteo forecast',
                (x->'daily'->'temperature_2m_max'->>i)::real, (x->'daily'->'temperature_2m_min'->>i)::real, (x->'daily'->'precipitation_sum'->>i)::real,
                (x->'daily'->'precipitation_probability_max'->>i)::real, (x->'daily'->'relative_humidity_2m_mean'->>i)::real,
                (x->'daily'->'wind_speed_10m_max'->>i)::real, (x->'daily'->'wind_direction_10m_dominant'->>i)::real,
                (x->'daily'->'et0_fao_evapotranspiration'->>i)::real, (x->'daily'->'shortwave_radiation_sum'->>i)::real,
                (x->'daily'->'soil_moisture_0_to_7cm_mean'->>i)::real, (x->'daily'->'soil_temperature_0_to_7cm_mean'->>i)::real,
                (x->'daily'->'cloud_cover_mean'->>i)::real, (x->'daily'->'surface_pressure_mean'->>i)::real)
        on conflict (geo, day) do update set is_forecast = excluded.is_forecast, issued_at = excluded.issued_at, source = excluded.source,
          tmax = excluded.tmax, tmin = excluded.tmin, rain = excluded.rain, rain_prob = excluded.rain_prob, rh = excluded.rh, wind = excluded.wind,
          wind_dir = excluded.wind_dir, et0 = excluded.et0, rad = excluded.rad, soil_moist = excluded.soil_moist, soil_temp = excluded.soil_temp,
          cloud = excluded.cloud, pressure = excluded.pressure
        where w.is_forecast or w.day >= current_date - 1;           -- archive (observed) rows are not overwritten by forecasts
        n := n + 1;
      end loop;
      insert into public.weather_now as w (geo, at, temp, rh, rain, code, wind, pressure, cloud, today_rain, today_max, rain_chance, source, fetched_at)
      values (r.geo, ((x->'current'->>'time') || ':00+05:30')::timestamptz, (x->'current'->>'temperature_2m')::real, (x->'current'->>'relative_humidity_2m')::real,
              (x->'current'->>'precipitation')::real, (x->'current'->>'weather_code')::int, (x->'current'->>'wind_speed_10m')::real,
              (x->'current'->>'surface_pressure')::real, (x->'current'->>'cloud_cover')::real,
              (x->'daily'->'precipitation_sum'->>0)::real, (x->'daily'->'temperature_2m_max'->>0)::real, (x->'daily'->'precipitation_probability_max'->>0)::real,
              'open-meteo', now())
      on conflict (geo) do update set at = excluded.at, temp = excluded.temp, rh = excluded.rh, rain = excluded.rain, code = excluded.code,
        wind = excluded.wind, pressure = excluded.pressure, cloud = excluded.cloud, today_rain = excluded.today_rain, today_max = excluded.today_max,
        rain_chance = excluded.rain_chance, fetched_at = now();
      insert into public.weather_fc_snap (geo, issued, rain_7d, rain_max_day, tmax_7d, tmin_7d, heat_days, heavy_rain_days)
      select r.geo, current_date, sum(rain), max(rain), max(tmax), min(tmin), count(*) filter (where tmax >= 40), count(*) filter (where rain >= 64.5)
      from public.weather_daily where geo = r.geo and day between current_date and current_date + 6
      on conflict (geo, issued) do update set rain_7d = excluded.rain_7d, rain_max_day = excluded.rain_max_day, tmax_7d = excluded.tmax_7d,
        tmin_7d = excluded.tmin_7d, heat_days = excluded.heat_days, heavy_rain_days = excluded.heavy_rain_days;
    end loop;
    latest := current_date;
  when 'openmeteo_archive' then
    x := p_content::jsonb;
    if x->'daily' is null then raise exception 'schema change: no daily block'; end if;
    for i in 0 .. jsonb_array_length(x->'daily'->'time') - 1 loop
      d := (x->'daily'->'time'->>i)::date;
      continue when x->'daily'->'temperature_2m_max'->>i is null and x->'daily'->'precipitation_sum'->>i is null;
      insert into public.weather_daily as w (geo, day, is_forecast, issued_at, source, tmax, tmin, rain, rh, wind, wind_dir, et0, rad, soil_moist, soil_temp, cloud, pressure)
      values (t.params->>'geo', d, false, now(), 'open-meteo archive (ERA5)',
              (x->'daily'->'temperature_2m_max'->>i)::real, (x->'daily'->'temperature_2m_min'->>i)::real, (x->'daily'->'precipitation_sum'->>i)::real,
              (x->'daily'->'relative_humidity_2m_mean'->>i)::real, (x->'daily'->'wind_speed_10m_max'->>i)::real, (x->'daily'->'wind_direction_10m_dominant'->>i)::real,
              (x->'daily'->'et0_fao_evapotranspiration'->>i)::real, (x->'daily'->'shortwave_radiation_sum'->>i)::real,
              (x->'daily'->'soil_moisture_0_to_7cm_mean'->>i)::real, (x->'daily'->'soil_temperature_0_to_7cm_mean'->>i)::real,
              (x->'daily'->'cloud_cover_mean'->>i)::real, (x->'daily'->'surface_pressure_mean'->>i)::real)
      on conflict (geo, day) do update set is_forecast = false, issued_at = now(), source = excluded.source, tmax = excluded.tmax, tmin = excluded.tmin,
        rain = excluded.rain, rain_prob = null, rh = excluded.rh, wind = excluded.wind, wind_dir = excluded.wind_dir, et0 = excluded.et0, rad = excluded.rad,
        soil_moist = excluded.soil_moist, soil_temp = excluded.soil_temp, cloud = excluded.cloud, pressure = excluded.pressure;
      n := n + 1; latest := greatest(latest, d);
    end loop;
  when 'frankfurter' then
    j := p_content::jsonb;
    if j->'rates' is null then raise exception 'schema change: no rates'; end if;
    for r in select key::date as day, value as v from jsonb_each(j->'rates') loop
      -- ECB reference rates are per EUR; INR per USD / CNY / GBP / JPY are cross rates computed from the same fixing
      n := n + private.ext_put(src, 'fx_inr_per_eur', '', 'world', 'D', r.day, (r.v->>'INR')::numeric, 'INR/EUR', null, null, pub);
      n := n + private.ext_put(src, 'fx_inr_per_usd', '', 'world', 'D', r.day, round((r.v->>'INR')::numeric / nullif((r.v->>'USD')::numeric, 0), 4), 'INR/USD', null, null, pub);
      n := n + private.ext_put(src, 'fx_inr_per_cny', '', 'world', 'D', r.day, round((r.v->>'INR')::numeric / nullif((r.v->>'CNY')::numeric, 0), 4), 'INR/CNY', null, null, pub);
      n := n + private.ext_put(src, 'fx_inr_per_gbp', '', 'world', 'D', r.day, round((r.v->>'INR')::numeric / nullif((r.v->>'GBP')::numeric, 0), 4), 'INR/GBP', null, null, pub);
      latest := greatest(latest, r.day);
    end loop;
  when 'comtrade' then
    j := p_content::jsonb;
    if j->'data' is null then raise exception 'schema change: no data'; end if;
    for x in select * from jsonb_array_elements(j->'data') loop
      d := make_date((x->>'refYear')::int, (x->>'refMonth')::int, 1);
      for r in select crop from public.hs_codes where hs_code = x->>'cmdCode' loop
        n := n + private.ext_put(src, 'trade_' || lower(x->>'flowCode') || '_value_usd', r.crop, 'IN', 'M', d, (x->>'primaryValue')::numeric, 'USD', null, null, pub);
        if (x->>'netWgt') is not null and (x->>'netWgt')::numeric > 0 then
          n := n + private.ext_put(src, 'trade_' || lower(x->>'flowCode') || '_qty_kg', r.crop, 'IN', 'M', d, (x->>'netWgt')::numeric, 'kg', null, null, pub);
        end if;
      end loop;
      update public.hs_codes set comtrade_desc = left(x->>'cmdDesc', 200) where hs_code = x->>'cmdCode' and comtrade_desc is null;
      latest := greatest(latest, d);
    end loop;
  when 'gdelt' then
    j := p_content::jsonb;
    for x in select * from jsonb_array_elements(coalesce(j->'articles', '[]')) loop
      n := n + private.ext_add_event(src, 'news', x->>'title', x->>'url', to_timestamp(x->>'seendate', 'YYYYMMDD"T"HH24MISS"Z"'), 'unverified');
    end loop;
    latest := current_date;
  when 'pib_rss' then
    xmlv := xmlparse(document regexp_replace(p_content, '^\uFEFF', ''));
    for r in select (xpath('title/text()', it))[1]::text as title, (xpath('link/text()', it))[1]::text as link,
                    (xpath('pubDate/text()', it))[1]::text as pd from unnest(xpath('//item', xmlv)) it loop
      n := n + private.ext_add_event(src, 'official_release', r.title, r.link, coalesce(nullif(r.pd, '')::timestamptz, now()), 'official');
    end loop;
    latest := current_date;
  when 'fao_fpi' then
    for r in select split_part(l, ',', 1) as dt, split_part(l, ',', 2) as food, split_part(l, ',', 3) as meat, split_part(l, ',', 4) as dairy,
                    split_part(l, ',', 5) as cereals, split_part(l, ',', 6) as oils, split_part(l, ',', 7) as sugar
             from unnest(string_to_array(replace(p_content, chr(13), ''), chr(10))) l where l ~ '^\d{4}-\d{2}' loop
      d := (left(r.dt, 7) || '-01')::date;
      n := n + private.ext_put(src, 'fao_food_price_index', '', 'world', 'M', d, nullif(r.food, '')::numeric, 'index 2014-2016=100', null, null, pub);
      n := n + private.ext_put(src, 'fao_cereals_price_index', '', 'world', 'M', d, nullif(r.cereals, '')::numeric, 'index 2014-2016=100', null, null, pub);
      n := n + private.ext_put(src, 'fao_oils_price_index', '', 'world', 'M', d, nullif(r.oils, '')::numeric, 'index 2014-2016=100', null, null, pub);
      n := n + private.ext_put(src, 'fao_sugar_price_index', '', 'world', 'M', d, nullif(r.sugar, '')::numeric, 'index 2014-2016=100', null, null, pub);
      n := n + private.ext_put(src, 'fao_dairy_price_index', '', 'world', 'M', d, nullif(r.dairy, '')::numeric, 'index 2014-2016=100', null, null, pub);
      latest := greatest(latest, d);
    end loop;
    if n = 0 and latest is null then raise exception 'schema change: no monthly rows'; end if;
  when 'modis_ndvi' then
    j := p_content::jsonb;
    if j->'subset' is null then raise exception 'schema change: no subset'; end if;
    for x in select * from jsonb_array_elements(j->'subset') loop
      d := to_date(substr(x->>'modis_date', 2), 'YYYYDDD');
      if t.params->>'band' = '250m_16_days_NDVI' then
        -- 5 x 5 km window median, fill value (-3000) and out-of-range pixels dropped; cloud masking via the reliability band below
        insert into private.ndvi_stage (geo, day, ndvi, reliab) values (t.params->>'geo', d,
          (select array_agg(e::int) from jsonb_array_elements_text(x->'data') e), null)
        on conflict (geo, day) do update set ndvi = excluded.ndvi;
      else
        insert into private.ndvi_stage (geo, day, ndvi, reliab) values (t.params->>'geo', d, null,
          (select array_agg(e::int) from jsonb_array_elements_text(x->'data') e))
        on conflict (geo, day) do update set reliab = excluded.reliab;
      end if;
      latest := greatest(latest, d);
    end loop;
    -- combine: keep pixels with reliability 0 (good) or 1 (marginal); store the median and the share of usable pixels
    perform private.ndvi_combine(t.params->>'geo');
    n := 1;
  when 'apy' then
    j := p_content::jsonb;
    if j->'records' is null then raise exception 'schema change: no records'; end if;
    for x in select * from jsonb_array_elements(j->'records') loop
      d := make_date(left(x->>'crop_year', 4)::int, 1, 1);
      g := 'D:' || initcap(trim(x->>'district_name'));
      n := n + private.ext_put(src, 'area_ha_' || lower(trim(x->>'season')), trim(x->>'crop'), g, 'A', d, nullif(x->>'area_', '')::numeric, 'ha', null, null, pub);
      n := n + private.ext_put(src, 'production_' || lower(trim(x->>'season')), trim(x->>'crop'), g, 'A', d, nullif(x->>'production_', '')::numeric,
                               case when trim(x->>'crop') ilike 'coconut%' then 'nuts' when trim(x->>'crop') ilike any(array['cotton%', 'jute%', 'mesta%']) then 'bales' else 't' end,
                               null, null, pub);
      latest := greatest(latest, d);
    end loop;
    if jsonb_array_length(j->'records') = 1000 then        -- next page
      insert into private.ext_tasks (source_id, task_key, params, priority)
      values (src, (t.params->>'state') || '|' || ((t.params->>'offset')::int + 1000), jsonb_build_object('state', t.params->>'state', 'offset', (t.params->>'offset')::int + 1000), t.priority)
      on conflict do nothing;
    end if;
  when 'ext_json' then
    j := p_content::jsonb;
    if j->'observations' is null then raise exception 'schema change: no observations'; end if;
    pub := coalesce((j->>'published_at')::timestamptz, now());
    for x in select * from jsonb_array_elements(j->'observations') loop
      -- [source_id, indicator, commodity, geo, period, obs_date, value, unit, value_orig, unit_orig, status]
      n := n + private.ext_put(x->>0, x->>1, x->>2, x->>3, x->>4, (x->>5)::date, (x->>6)::numeric, x->>7, (x->>8)::numeric, x->>9, pub, coalesce(x->>10, 'valid'));
      update public.ext_sources set last_observation = greatest(last_observation, (x->>5)::date), last_success = now(), status = 'ok', fail_count = 0
      where id = x->>0 and (last_observation is null or last_observation < (x->>5)::date or last_success < now() - interval '1 minute');
    end loop;
    for x in select * from jsonb_array_elements(coalesce(j->'calendar', '[]')) loop
      insert into public.calendar_events (day, name, kind, region, source) values ((x->>0)::date, x->>1, x->>2, x->>3, x->>4) on conflict do nothing;
      n := n + 1;
    end loop;
    for x in select * from jsonb_array_elements(coalesce(j->'sources', '[]')) loop          -- per CI connector status
      update public.ext_sources set last_attempt = (x->>'attempt')::timestamptz,
             last_success = case when x->>'ok' = 'true' then (x->>'attempt')::timestamptz else last_success end,
             last_error = case when x->>'ok' = 'true' then null else left(x->>'error', 300) end,
             fail_count = case when x->>'ok' = 'true' then 0 else fail_count + 1 end,
             status = case when x->>'ok' = 'true' then 'ok' when fail_count >= 2 then 'failing' else status end,
             last_publication = coalesce((x->>'published')::timestamptz, last_publication)
      where id = x->>'id';
    end loop;
    latest := current_date;
  when 'geocode' then
    j := p_content::jsonb;
    x := (select e from jsonb_array_elements(coalesce(j->'results', '[]')) e
          where coalesce(e->>'admin1', '') ilike coalesce(t.params->>'admin1', '%') limit 1);
    if x is not null then
      insert into public.weather_places (geo, name, kind, lat, lon, coord_source, note)
      values (t.params->>'geo', t.params->>'name', 'region', (x->>'latitude')::numeric, (x->>'longitude')::numeric,
              'Open-Meteo geocoding (GeoNames ' || coalesce(x->>'id', '') || ')', t.params->>'note')
      on conflict (geo) do nothing;
      n := 1;
    end if;
  else
    raise exception 'no parser %', s.parser;
  end case;

  update public.ext_sources set last_success = now(), fail_count = 0, last_error = null, status = 'ok',
         last_observation = greatest(last_observation, latest) where id = src;
  if task <> '' then
    update private.ext_tasks set status = case when status = 'repeat' then 'repeat' else 'done' end, rows = n, updated_at = now()
    where source_id = src and task_key = task;
  end if;
  insert into private.fetch_log(kind, day, status, rows, received, provider_id, response_ms) values ('ext', current_date, 200, n, n, src, p_ms);
exception when others then
  update public.ext_sources set fail_count = fail_count + 1, last_error = left('parse: ' || sqlerrm, 300),
         status = case when sqlerrm like 'schema change%' then 'failing' else status end,
         next_run = now() + least(coalesce(refresh, interval '1 hour') * power(2, least(fail_count, 5)), interval '1 day') where id = src;
  if task <> '' then
    update private.ext_tasks set status = case when status = 'repeat' then 'repeat' when tries >= 6 then 'failed' else 'todo' end,
           note = left('parse: ' || sqlerrm, 200), next_try = now() + interval '30 minutes', updated_at = now() where source_id = src and task_key = task;
  end if;
  insert into private.fetch_log(kind, day, status, error, provider_id, response_ms) values ('ext', current_date, p_status, left('parse: ' || sqlerrm, 300), src, p_ms);
end $$;
