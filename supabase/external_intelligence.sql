-- Prompt 3: external agricultural intelligence. One registry, one observation table, one event table, a shared weather
-- cache, structured trade policy, one scheduler (private.ext_step, pg_cron) and one ingest dispatcher
-- (private.ext_ingest, called from private.process_responses for fetch_queue kind 'ext').
-- Additive. Small tables only (monthly/daily series, wide weather rows); nothing per market.

-- ---------- registry ----------
create table if not exists public.ext_sources (
  id text primary key,
  provider text not null, category text not null, indicators text not null,
  endpoint text not null, access text not null check (access in ('pg_net', 'ci', 'admin', 'none')),
  parser text, permission text not null, cost text not null default 'Rs 0',
  geo_coverage text, commodity_coverage text, frequency text, refresh interval, reporting_delay interval,
  history_from date, alternatives text[] not null default '{}',
  enabled boolean not null default true,
  status text not null default 'pending' check (status in ('pending', 'ok', 'stale', 'failing', 'blocked', 'unavailable')),
  last_attempt timestamptz, last_success timestamptz, last_observation date, last_publication timestamptz,
  next_run timestamptz default now(), fail_count int not null default 0, last_error text,
  calls_day date, calls_today int not null default 0, expected_calls_day numeric, freshness_max interval, note text);
alter table public.ext_sources enable row level security;
create policy "ext_sources read" on public.ext_sources for select to anon, authenticated using (true);
create policy "ext_sources admin" on public.ext_sources for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.ext_sources to anon, authenticated;
grant insert, update, delete on public.ext_sources to authenticated;

create table if not exists private.ext_tasks (
  source_id text not null references public.ext_sources(id) on delete cascade, task_key text not null,
  params jsonb not null default '{}', status text not null default 'todo' check (status in ('todo', 'queued', 'done', 'failed', 'repeat')),
  priority int not null default 5, tries int not null default 0, rows int, note text,
  next_try timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (source_id, task_key));

-- ---------- observations (every external number) ----------
create table if not exists public.ext_observations (
  source_id text not null, indicator text not null, commodity text not null default '', geo text not null default '',
  period text not null check (period in ('H', 'D', 'W', 'M', 'Q', 'A', 'MY', 'S')), obs_date date not null,
  value numeric, unit text not null, value_orig numeric, unit_orig text,
  published_at timestamptz, effective_date date, ingested_at timestamptz not null default now(),
  revision int not null default 1, status text not null default 'valid' check (status in ('valid', 'estimate', 'proxy', 'flagged')),
  note text,
  primary key (source_id, indicator, commodity, geo, obs_date));
create index if not exists ext_obs_ind_idx on public.ext_observations (indicator, obs_date desc);
alter table public.ext_observations enable row level security;
create policy "ext_obs read" on public.ext_observations for select to anon, authenticated using (true);
grant select on public.ext_observations to anon, authenticated;
create table if not exists private.ext_revisions (like public.ext_observations);
alter table private.ext_revisions add column if not exists replaced_at timestamptz not null default now();
create or replace function private.ext_obs_revision() returns trigger language plpgsql as $$
begin
  if new.value is distinct from old.value or new.unit is distinct from old.unit then
    insert into private.ext_revisions select old.*, now();
    new.revision := old.revision + 1;
  end if;
  return new;
end $$;
drop trigger if exists ext_obs_revision on public.ext_observations;
create trigger ext_obs_revision before update on public.ext_observations for each row execute function private.ext_obs_revision();

-- ---------- events (news, official releases, disasters) ----------
create table if not exists public.ext_events (
  id bigint generated always as identity primary key,
  source_id text not null, kind text not null check (kind in ('news', 'official_release', 'disaster_warning', 'pest', 'policy')),
  event_type text not null default 'general', title text not null, url text not null, url_hash text not null unique,
  title_key text not null, published_at timestamptz, effective_from date, effective_to date,
  status text not null default 'reported' check (status in ('rumour', 'reported', 'opinion', 'proposed', 'announced', 'approved',
                                                           'active', 'suspended', 'expired', 'withdrawn', 'corrected')),
  verification text not null default 'unverified' check (verification in ('unverified', 'official', 'admin_verified', 'rejected')),
  commodities text[] not null default '{}', countries text[] not null default '{}', states text[] not null default '{}',
  exposure text[] not null default '{}', supporting_urls text[] not null default '{}', dup_count int not null default 0,
  created_at timestamptz not null default now());
create index if not exists ext_events_key_idx on public.ext_events (title_key, published_at desc);
create index if not exists ext_events_comm_idx on public.ext_events using gin (commodities);
alter table public.ext_events enable row level security;
create policy "ext_events read" on public.ext_events for select to anon, authenticated using (verification <> 'rejected');
create policy "ext_events admin" on public.ext_events for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.ext_events to anon, authenticated;
grant update on public.ext_events to authenticated;

-- ---------- structured trade / government policy (versioned) ----------
create table if not exists public.trade_policy (
  id bigint generated always as identity primary key,
  commodity text not null, hs_code text, product_form text,
  measure text not null check (measure in ('import_tariff', 'export_duty', 'fixed_duty', 'export_ban', 'import_ban', 'mep',
     'import_quota', 'export_quota', 'trq', 'anti_dumping', 'stock_limit', 'msp', 'procurement', 'subsidy', 'stock_release', 'other')),
  origin text, destination text, prev_value numeric, new_value numeric, unit text,
  pp_change numeric generated always as (case when unit = '%' then new_value - prev_value end) stored,
  announced date, effective date, expiry date, exceptions text, notification_id text, source_url text,
  status text not null default 'announced' check (status in ('proposed', 'announced', 'approved', 'active', 'suspended', 'expired', 'withdrawn')),
  verification text not null default 'unverified' check (verification in ('unverified', 'official', 'admin_verified')),
  version int not null default 1, supersedes bigint references public.trade_policy(id), note text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());
alter table public.trade_policy enable row level security;
create policy "policy read verified" on public.trade_policy for select to anon, authenticated using (verification <> 'unverified' or public.is_admin());
create policy "policy admin" on public.trade_policy for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.trade_policy to anon, authenticated;
grant insert, update, delete on public.trade_policy to authenticated;

-- ---------- HS codes (several per crop, with validity) ----------
create table if not exists public.hs_codes (
  crop text not null, hs_code text not null, form text, description text, comtrade_desc text,
  valid_from date not null default '2017-01-01', valid_to date, primary key (crop, hs_code));
alter table public.hs_codes enable row level security;
create policy "hs read" on public.hs_codes for select to anon, authenticated using (true);
create policy "hs admin" on public.hs_codes for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.hs_codes to anon, authenticated;
grant insert, update, delete on public.hs_codes to authenticated;

-- ---------- crop x feature-group relevance (modelling hypotheses until Prompt 4 tests them) ----------
create table if not exists public.crop_feature_relevance (
  crop text not null, feature_group text not null, basis text not null, status text not null default 'hypothesis',
  primary key (crop, feature_group));
alter table public.crop_feature_relevance enable row level security;
create policy "rel read" on public.crop_feature_relevance for select to anon, authenticated using (true);
create policy "rel admin" on public.crop_feature_relevance for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.crop_feature_relevance to anon, authenticated;
grant insert, update, delete on public.crop_feature_relevance to authenticated;

-- ---------- shared weather cache ----------
create table if not exists public.weather_places (
  geo text primary key, name text not null, kind text not null check (kind in ('district', 'district_new', 'region', 'mandi', 'corridor')),
  lat numeric not null, lon numeric not null, coord_source text not null, lgd text, note text);
alter table public.weather_places enable row level security;
create policy "wp read" on public.weather_places for select to anon, authenticated using (true);
grant select on public.weather_places to anon, authenticated;

create table if not exists public.weather_daily (
  geo text not null, day date not null, is_forecast boolean not null, issued_at timestamptz not null, source text not null,
  tmax real, tmin real, rain real, rain_prob real, rh real, wind real, wind_dir real, et0 real, rad real,
  soil_moist real, soil_temp real, cloud real, pressure real,
  primary key (geo, day));
alter table public.weather_daily enable row level security;
create policy "wd read" on public.weather_daily for select to anon, authenticated using (true);
grant select on public.weather_daily to anon, authenticated;

create table if not exists public.weather_now (
  geo text primary key, at timestamptz not null, temp real, rh real, rain real, code int, wind real, pressure real, cloud real,
  today_rain real, today_max real, rain_chance real, source text not null, fetched_at timestamptz not null default now());
alter table public.weather_now enable row level security;
create policy "wn read" on public.weather_now for select to anon, authenticated using (true);
grant select on public.weather_now to anon, authenticated;

-- forecast vintages, compact: what the 7-day forecast said on each issue day (for leakage-free forecast features)
create table if not exists public.weather_fc_snap (
  geo text not null, issued date not null, rain_7d real, rain_max_day real, tmax_7d real, tmin_7d real, heat_days int,
  heavy_rain_days int, primary key (geo, issued));
alter table public.weather_fc_snap enable row level security;
create policy "wfs read" on public.weather_fc_snap for select to anon, authenticated using (true);
grant select on public.weather_fc_snap to anon, authenticated;

-- ---------- calendar (festivals, holidays; CI publishes from the open-source holidays package) ----------
create table if not exists public.calendar_events (
  day date not null, name text not null, kind text not null, region text not null default 'IN', source text not null,
  primary key (day, name, region));
alter table public.calendar_events enable row level security;
create policy "cal read" on public.calendar_events for select to anon, authenticated using (true);
grant select on public.calendar_events to anon, authenticated;
