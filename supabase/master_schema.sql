-- Agricultural master data, independent of price records (Part 3.5A). Additive only; safe to re-run.
-- Districts, mandals and lineage come from LGD; markets from the department's AMC list and every market name Agmarknet
-- has reported; market-commodity relations from observed reports. Price tables are untouched.

-- ---------------------------------------------------------------- geography
create table if not exists public.geo_districts (
  lgd_code   text primary key,
  state      text not null default 'Andhra Pradesh',
  name       text not null,
  name_te    text,
  te_checked boolean not null default false,          -- Telugu spelling reviewed by a Telugu reader
  short_code text,
  hq         text,
  lat        double precision, lon double precision,  -- only when verified (none yet)
  valid_from date not null,
  valid_to   date,
  source     text not null
);
create table if not exists public.geo_mandals (
  lgd_code     text primary key,
  name         text not null,
  name_te      text,
  district_lgd text not null references public.geo_districts (lgd_code),
  old_district text,                                   -- district in the 13-district scheme (LGD export before 2022)
  census2011   text,
  source       text not null
);
create index if not exists geo_mandals_district_idx on public.geo_mandals (district_lgd);
create table if not exists public.geo_district_aliases (
  alias        text not null,
  scheme       text not null check (scheme in ('current', 'old13', 'te', 'other')),
  district_lgd text references public.geo_districts (lgd_code),
  old_district text,
  source       text not null,
  primary key (alias, scheme),
  check (district_lgd is not null or old_district is not null)
);
-- how the 13 old districts relate to today's 28, counted in mandals (from LGD membership, not assumed)
create or replace view public.geo_district_lineage with (security_invoker = true) as
  select old_district, district_lgd, count(*)::int as mandals,
         round(count(*)::numeric / sum(count(*)) over (partition by old_district), 3) as share_of_old,
         round(count(*)::numeric / sum(count(*)) over (partition by district_lgd), 3) as share_of_new
  from public.geo_mandals where old_district is not null group by old_district, district_lgd;

-- ---------------------------------------------------------------- markets
create table if not exists public.market_committees (
  id            text primary key,
  name          text not null,
  name_te       text,
  town_key      text not null,
  old_district  text not null,
  district_lgd  text references public.geo_districts (lgd_code),
  mandal_lgd    text references public.geo_mandals (lgd_code),
  basis         text not null,
  source        text not null,
  list_serial   int,
  marked_new    boolean not null default false,
  status        text not null default 'listed' check (status in ('listed', 'active', 'closed', 'unknown')),
  verified_at   date not null default current_date
);
create table if not exists public.markets (
  id                 text primary key,
  name               text not null,
  name_te            text,
  kind               text not null check (kind in ('yard', 'sub_yard', 'rythu_bazar', 'procurement_centre', 'other')),
  district_lgd       text references public.geo_districts (lgd_code),
  mandal_lgd         text references public.geo_mandals (lgd_code),
  old_districts      text[] not null default '{}',
  committee_id       text references public.market_committees (id),
  enam               boolean,                         -- null = not checked
  lat                double precision, lon double precision,
  address            text,
  status             text not null default 'reported' check (status in ('reported', 'active', 'inactive', 'closed', 'unknown')),
  mapping_basis      text not null,
  mapping_confidence text,
  first_seen         date,
  last_seen          date,
  sources            text[] not null default '{}',
  verified_at        date not null default current_date
);
create index if not exists markets_district_idx on public.markets (district_lgd);
create table if not exists public.market_aliases (
  source      text not null,
  source_name text not null,
  market_id   text not null references public.markets (id),
  primary key (source, source_name)
);
create table if not exists public.market_commodity_history (
  market_id  text not null references public.markets (id),
  commodity  text not null,
  crop       text,
  first_seen date, last_seen date, n_obs int not null default 0,
  months     text[] not null default '{}',
  source     text not null,
  primary key (market_id, commodity, source)
);
create index if not exists mch_crop_idx on public.market_commodity_history (crop);

-- names seen in incoming data that the master does not know yet (filled daily), and uncertain matches
create table if not exists public.master_review (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('market_name', 'district_name', 'market_district_conflict', 'commodity_name')),
  value       text not null,
  detail      jsonb not null default '{}',
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  n           int not null default 1,
  status      text not null default 'open' check (status in ('open', 'resolved', 'ignored')),
  unique (kind, value)
);

-- RLS: reference data readable by everyone; only admins change it; history kept
do $$ declare t text; begin
  foreach t in array array['geo_districts','geo_mandals','geo_district_aliases','market_committees','markets','market_aliases','market_commodity_history'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: read" on public.%I', t, t);
    execute format('drop policy if exists "%s: admin" on public.%I', t, t);
    execute format('create policy "%s: read" on public.%I for select to anon, authenticated using (true)', t, t);
    execute format('create policy "%s: admin" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t, t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update on public.%I to authenticated', t);
  end loop;
end $$;
alter table public.master_review enable row level security;
drop policy if exists "master_review: admin" on public.master_review;
create policy "master_review: admin" on public.master_review for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, update on public.master_review to authenticated;
revoke all on public.master_review from anon;
grant select on public.geo_district_lineage to anon, authenticated;

drop trigger if exists markets_history on public.markets;
create trigger markets_history after insert or update or delete on public.markets for each row execute function public.log_change('id');
drop trigger if exists market_committees_history on public.market_committees;
create trigger market_committees_history after insert or update or delete on public.market_committees for each row execute function public.log_change('id');
drop trigger if exists geo_districts_history on public.geo_districts;
create trigger geo_districts_history after insert or update or delete on public.geo_districts for each row execute function public.log_change('lgd_code');
drop trigger if exists market_aliases_history on public.market_aliases;
create trigger market_aliases_history after insert or update or delete on public.market_aliases for each row execute function public.log_change('source_name');

-- market id of a source record: plain name, or name|district when one name is used for two places (Rompicherla)
create or replace function public.market_id_of(p_market text, p_district text) returns text language sql stable set search_path = public as $$
  select coalesce((select market_id from public.market_aliases where source = 'agmarknet' and source_name = p_market),
                  (select market_id from public.market_aliases where source = 'agmarknet' and source_name = p_market || '|' || coalesce(p_district, '')))
$$;
grant execute on function public.market_id_of(text, text) to anon, authenticated;

-- ---------------------------------------------------------------- relationships from observed reports
-- every market x commodity ever reported (live table via aliases + archive), with a status; never invents a pair.
-- Kept as a table refreshed daily (private.refresh_market_commodities) so the app's look-ups are instant.
create table if not exists public.market_commodities (
  market_id  text not null references public.markets (id),
  commodity  text not null,
  crop       text,
  first_seen date, last_seen date, n_obs int not null default 0,
  sources    text[] not null default '{}',
  status     text not null check (status in ('currently_reporting', 'reported_this_year', 'historically_traded', 'officially_listed', 'seasonal', 'alternative_source', 'unknown', 'confirmed_unavailable')),
  refreshed_at timestamptz not null default now(),
  primary key (market_id, commodity)
);
create index if not exists market_commodities_crop_idx on public.market_commodities (crop, status);
alter table public.market_commodities enable row level security;
drop policy if exists "market_commodities: read" on public.market_commodities;
create policy "market_commodities: read" on public.market_commodities for select to anon, authenticated using (true);
grant select on public.market_commodities to anon, authenticated;
create or replace function private.refresh_market_commodities() returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with live as (
    select x.market_id, p.commodity, max(p.crop) crop, min(p.arrival_date) first_seen, max(p.arrival_date) last_seen, count(*)::int n_obs
    from public.mandi_prices p cross join lateral (select public.market_id_of(p.market, p.district) market_id) x
    where x.market_id is not null group by x.market_id, p.commodity),
  allr as (
    select market_id, commodity, crop, first_seen, last_seen, n_obs, 'agmarknet_live' source from live
    union all select market_id, commodity, crop, first_seen, last_seen, n_obs, source from public.market_commodity_history),
  agg as (
    select market_id, commodity, max(crop) crop, min(first_seen) first_seen, max(last_seen) last_seen, sum(n_obs)::int n_obs,
           array_agg(distinct source) sources from allr group by market_id, commodity)
  insert into public.market_commodities (market_id, commodity, crop, first_seen, last_seen, n_obs, sources, status, refreshed_at)
    select market_id, commodity, crop, first_seen, last_seen, n_obs, sources,
           case when last_seen >= current_date - 14 then 'currently_reporting'
                when last_seen >= current_date - 365 then 'reported_this_year' else 'historically_traded' end, now()
    from agg
  on conflict (market_id, commodity) do update set crop = excluded.crop, first_seen = excluded.first_seen, last_seen = excluded.last_seen,
    n_obs = excluded.n_obs, sources = excluded.sources, refreshed_at = now(),
    status = case when market_commodities.status = 'confirmed_unavailable' then market_commodities.status else excluded.status end;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.refresh_market_commodities() from public, anon, authenticated;

-- one call for the app: markets of a district (or all), with this crop's status first
create or replace function public.market_directory(p_district text default null, p_crop text default null)
returns table (id text, name text, kind text, district_lgd text, committee text, crop_status text, crop_last date, crop_n int,
               last_seen date, mapping_confidence text)
language sql stable security definer set search_path = public as $$
  select m.id, m.name, m.kind, m.district_lgd, c.name,
         mc.status, mc.last_seen, mc.n_obs, m.last_seen, m.mapping_confidence
  from public.markets m
  left join public.market_committees c on c.id = m.committee_id
  left join lateral (select case when bool_or(x.status = 'currently_reporting') then 'currently_reporting'
                                 when bool_or(x.status = 'reported_this_year') then 'reported_this_year' else 'historically_traded' end as status,
                            max(x.last_seen) as last_seen, sum(x.n_obs)::int as n_obs
                     from public.market_commodities x where x.market_id = m.id and x.crop = p_crop having count(*) > 0) mc on p_crop is not null
  where p_district is null or m.district_lgd = p_district
  order by case mc.status when 'currently_reporting' then 0 when 'reported_this_year' then 1 when 'historically_traded' then 2 else 3 end,
           mc.last_seen desc nulls last, m.name
$$;
grant execute on function public.market_directory(text, text) to anon, authenticated;

-- live rows with their current district and market id (resolved through the master, original fields kept)
create or replace view public.mandi_prices_geo with (security_invoker = true) as
  select p.*, x.market_id, m.district_lgd as market_district_lgd
  from public.mandi_prices_clean p
  cross join lateral (select public.market_id_of(p.market, p.district) as market_id) x
  left join public.markets m on m.id = x.market_id;
grant select on public.mandi_prices_geo to anon, authenticated;

-- daily: names in the feed that the master does not know
create or replace function private.master_sync() returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; k integer;
begin
  insert into public.master_review (kind, value, detail)
    select 'market_name', p.market, jsonb_build_object('district', max(p.district), 'first', min(p.arrival_date), 'last', max(p.arrival_date), 'rows', count(*))
    from public.mandi_prices p
    where p.arrival_date >= current_date - 30 and public.market_id_of(p.market, p.district) is null group by p.market
  on conflict (kind, value) do update set last_seen = now(), n = master_review.n + 1, detail = excluded.detail;
  get diagnostics k = row_count; n := n + k;
  insert into public.master_review (kind, value, detail)
    select 'district_name', p.district, jsonb_build_object('rows', count(*), 'last', max(p.arrival_date))
    from public.mandi_prices p
    where p.arrival_date >= current_date - 30 and p.district is not null
      and not exists (select 1 from public.geo_district_aliases g where g.alias = p.district)
    group by p.district
  on conflict (kind, value) do update set last_seen = now(), n = master_review.n + 1, detail = excluded.detail;
  get diagnostics k = row_count; n := n + k;
  -- a market reported today under a district different from the master's
  insert into public.master_review (kind, value, detail)
    select 'market_district_conflict', p.market, jsonb_build_object('reported', p.district, 'master', m.district_lgd)
    from public.mandi_prices p
    join public.markets m on m.id = public.market_id_of(p.market, p.district)
    join public.geo_district_aliases g on g.alias = p.district and g.scheme = 'current'
    where p.arrival_date >= current_date - 3 and m.district_lgd is not null and g.district_lgd <> m.district_lgd
    group by p.market, p.district, m.district_lgd
  on conflict (kind, value) do update set last_seen = now(), n = master_review.n + 1, detail = excluded.detail;
  get diagnostics k = row_count; n := n + k;
  update public.markets m set last_seen = x.last
    from (select public.market_id_of(p.market, p.district) market_id, max(p.arrival_date) last from public.mandi_prices p
          where p.arrival_date >= current_date - 7 group by 1) x
    where m.id = x.market_id and (m.last_seen is null or m.last_seen < x.last);
  perform private.refresh_market_commodities();
  return n;
end $$;
revoke all on function private.master_sync() from public, anon, authenticated;
select cron.unschedule('master-sync') where exists (select 1 from cron.job where jobname = 'master-sync');
select cron.schedule('master-sync', '35 14 * * *', $$select private.master_sync()$$);

-- coverage report (district by district)
create or replace view public.district_market_coverage with (security_invoker = true) as
  select d.lgd_code, d.name,
    (select count(*) from public.market_committees c where c.district_lgd = d.lgd_code)::int as committees,
    (select count(*) from public.markets m where m.district_lgd = d.lgd_code and m.kind = 'yard')::int as yards,
    (select count(*) from public.markets m where m.district_lgd = d.lgd_code and m.kind = 'sub_yard')::int as sub_yards,
    (select count(*) from public.markets m where m.district_lgd = d.lgd_code and m.kind not in ('yard', 'sub_yard'))::int as other_markets,
    (select count(distinct m.id) from public.mandi_prices p join public.markets m on m.id = public.market_id_of(p.market, p.district)
       where m.district_lgd = d.lgd_code and p.arrival_date = (select max(arrival_date) from public.mandi_prices))::int as reporting_latest_day,
    (select count(*) from public.markets m where m.district_lgd = d.lgd_code and m.last_seen < current_date - 400)::int as historical_only,
    (select count(*) from public.market_committees c where c.district_lgd = d.lgd_code
       and not exists (select 1 from public.markets m where m.committee_id = c.id))::int as committees_without_price_source,
    (select count(*) from public.geo_mandals g where g.district_lgd = d.lgd_code)::int as mandals
  from public.geo_districts d;
grant select on public.district_market_coverage to anon, authenticated;

-- ---------------------------------------------------------------- import of the reviewed master data
-- pipeline/master_data.py writes data/master_full.json; the website publishes it; this pulls it (pg_net) and upserts.
-- Rows an admin changed (mapping_basis = 'admin') are never overwritten. Nothing is deleted.
create table if not exists private.master_import_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(), request_id bigint,
  status text, generated_at text, counts jsonb, error text);
create or replace function private.master_import_queue(p_url text default 'https://shreyashsp25.github.io/sell-now-or-store-andhra/data/master_full.json')
returns bigint language plpgsql security definer set search_path = public as $$
declare rid bigint;
begin
  select net.http_get(url := p_url, timeout_milliseconds := 120000) into rid;
  insert into private.master_import_log (request_id, status) values (rid, 'queued');
  return rid;
end $$;
create or replace function private.master_import_process() returns jsonb language plpgsql security definer set search_path = public as $$
declare l record; r record; j jsonb; c jsonb := '{}'; k int;
begin
  select * into l from private.master_import_log where status = 'queued' order by id desc limit 1;
  if l is null then return '{"status":"nothing queued"}'; end if;
  select * into r from net._http_response where id = l.request_id;
  if r is null then return '{"status":"waiting"}'; end if;
  if r.status_code <> 200 then
    update private.master_import_log set status = 'error', error = 'http ' || r.status_code where id = l.id;
    return jsonb_build_object('status', 'error', 'http', r.status_code);
  end if;
  j := r.content::jsonb;
  insert into public.geo_districts (lgd_code, name, name_te, short_code, hq, valid_from, source)
    select d->>'lgd', d->>'name', d->>'te', d->>'short', d->>'hq', (d->>'valid_from')::date, 'LGD' from jsonb_array_elements(j->'districts') d
  on conflict (lgd_code) do update set name = excluded.name, short_code = excluded.short_code, hq = excluded.hq,
    name_te = case when geo_districts.te_checked then geo_districts.name_te else excluded.name_te end;
  get diagnostics k = row_count; c := c || jsonb_build_object('districts', k);
  insert into public.geo_mandals (lgd_code, name, district_lgd, old_district, census2011, source)
    select m->>0, m->>1, m->>2, m->>3, m->>4, 'LGD' from jsonb_array_elements(j->'mandals') m
  on conflict (lgd_code) do update set name = excluded.name, district_lgd = excluded.district_lgd,
    old_district = coalesce(excluded.old_district, geo_mandals.old_district);
  get diagnostics k = row_count; c := c || jsonb_build_object('mandals', k);
  insert into public.geo_district_aliases (alias, scheme, district_lgd, old_district, source)
    select a->>0, a->>1, a->>2, a->>3, 'Agmarknet spellings checked against LGD' from jsonb_array_elements(j->'district_aliases') a
  on conflict (alias, scheme) do nothing;
  insert into public.market_committees (id, name, town_key, old_district, district_lgd, mandal_lgd, basis, source, list_serial, marked_new)
    select x->>'id', x->>'name', x->>'town_key', x->>'old_district', x->>'district', x->>'mandal', x->>'basis',
           'AP Agricultural Marketing Dept AMC list (republished copy)', (x->>'serial')::int, (x->>'new')::boolean
    from jsonb_array_elements(j->'committees') x
  on conflict (id) do update set district_lgd = excluded.district_lgd, mandal_lgd = excluded.mandal_lgd, basis = excluded.basis
    where market_committees.basis <> 'admin';
  get diagnostics k = row_count; c := c || jsonb_build_object('committees', k);
  insert into public.markets (id, name, kind, district_lgd, mandal_lgd, old_districts, committee_id, mapping_basis, mapping_confidence, first_seen, last_seen, sources)
    select x->>'id', x->>'name', x->>'kind', x->>'district', x->>'mandal', array(select jsonb_array_elements_text(x->'old')), x->>'committee',
           x->>'basis', x->>'confidence', (x->>'first')::date, (x->>'last')::date, array['agmarknet']
    from jsonb_array_elements(j->'markets') x
  on conflict (id) do update set name = excluded.name, district_lgd = excluded.district_lgd, mandal_lgd = excluded.mandal_lgd,
    committee_id = excluded.committee_id, mapping_basis = excluded.mapping_basis, mapping_confidence = excluded.mapping_confidence,
    first_seen = least(markets.first_seen, excluded.first_seen), last_seen = greatest(markets.last_seen, excluded.last_seen)
    where markets.mapping_basis <> 'admin';
  get diagnostics k = row_count; c := c || jsonb_build_object('markets', k);
  insert into public.market_aliases (source, source_name, market_id)
    select 'agmarknet', a->>0, a->>1 from jsonb_array_elements(j->'market_aliases') a
  on conflict (source, source_name) do update set market_id = excluded.market_id;
  get diagnostics k = row_count; c := c || jsonb_build_object('market_aliases', k);
  insert into public.market_commodity_history (market_id, commodity, crop, first_seen, last_seen, n_obs, months, source)
    select h->>0, h->>1, h->>2, (h->>3)::date, (h->>4)::date, (h->>5)::int, array(select jsonb_array_elements_text(h->6)), 'agmarknet_archive'
    from jsonb_array_elements(j->'history') h
  on conflict (market_id, commodity, source) do update set last_seen = excluded.last_seen, n_obs = excluded.n_obs, months = excluded.months, crop = excluded.crop;
  get diagnostics k = row_count; c := c || jsonb_build_object('history', k);
  update private.master_import_log set status = 'done', generated_at = j->>'generated_at', counts = c where id = l.id;
  return jsonb_build_object('status', 'done', 'generated_at', j->>'generated_at') || c;
exception when others then
  update private.master_import_log set status = 'error', error = sqlerrm where id = l.id;
  return jsonb_build_object('status', 'error', 'error', sqlerrm);
end $$;
revoke all on function private.master_import_queue(text) from public, anon, authenticated;
revoke all on function private.master_import_process() from public, anon, authenticated;
-- weekly refresh from the published file (after the Monday build)
select cron.unschedule('master-import') where exists (select 1 from cron.job where jobname = 'master-import');
select cron.schedule('master-import', '10 16 * * 1', $$select private.master_import_queue()$$);
select cron.unschedule('master-import-process') where exists (select 1 from cron.job where jobname = 'master-import-process');
select cron.schedule('master-import-process', '20 16 * * 1', $$select private.master_import_process()$$);

-- unplaced markets / committees go to the review queue too (applied as migration master_sync_unplaced)
alter table public.master_review drop constraint if exists master_review_kind_check;
alter table public.master_review add constraint master_review_kind_check
  check (kind in ('market_name', 'district_name', 'market_district_conflict', 'commodity_name', 'market_unplaced', 'committee_unplaced'));
create or replace function private.master_queue_unplaced() returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; k integer;
begin
  insert into public.master_review (kind, value, detail)
    select 'market_unplaced', m.id, jsonb_build_object('name', m.name, 'kind', m.kind, 'old_districts', m.old_districts, 'last_seen', m.last_seen)
    from public.markets m where m.district_lgd is null
  on conflict (kind, value) do update set last_seen = now(), detail = excluded.detail;
  get diagnostics k = row_count; n := n + k;
  insert into public.master_review (kind, value, detail)
    select 'committee_unplaced', c.id, jsonb_build_object('name', c.name, 'old_district', c.old_district)
    from public.market_committees c where c.district_lgd is null
  on conflict (kind, value) do update set last_seen = now(), detail = excluded.detail;
  get diagnostics k = row_count; n := n + k;
  update public.master_review r set status = 'resolved'
    where r.status = 'open' and ((r.kind = 'market_unplaced' and exists (select 1 from public.markets m where m.id = r.value and m.district_lgd is not null))
      or (r.kind = 'committee_unplaced' and exists (select 1 from public.market_committees c where c.id = r.value and c.district_lgd is not null)));
  return n;
end $$;
revoke all on function private.master_queue_unplaced() from public, anon, authenticated;
select cron.unschedule('master-unplaced') where exists (select 1 from cron.job where jobname = 'master-unplaced');
select cron.schedule('master-unplaced', '40 14 * * *', $$select private.master_queue_unplaced()$$);
