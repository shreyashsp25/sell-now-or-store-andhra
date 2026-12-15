-- =====================================================================
-- Live mandi prices for Andhra Pradesh (Agmarknet via data.gov.in)
-- Run once in Supabase SQL Editor after schema.sql. Safe to run again.
--
-- Supabase fetches the prices itself (pg_cron + pg_net), so nothing else has to be running:
--   * today's prices   : 13:00 and 19:00 IST every day  (resource "Current Daily Price ... (Mandi)")
--   * last 3 days again: 07:00 IST every day            (late reports; resource "Variety-wise Daily Market Prices")
--   * backfill         : every day from 21 Apr 2026 (the end of the stored data) to today, a few days a minute
-- The data.gov.in API key is kept in private.config, which the website/API cannot read.
-- =====================================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.config (key text primary key, value text not null);
-- >>> put your own data.gov.in API key here <<<
insert into private.config values ('datagov_key', 'PASTE-YOUR-DATA.GOV.IN-API-KEY-HERE')
  on conflict (key) do nothing;

-- ---------------------------------------------------------------- the prices
create table if not exists public.mandi_prices (
  arrival_date   date    not null,
  district       text,
  market         text    not null,
  commodity      text    not null,
  commodity_code int,
  variety        text    not null default '',
  grade          text    not null default '',
  min_price      numeric,
  max_price      numeric,
  modal_price    numeric not null,
  crop           text,                       -- one of the app's 25 crops, or null
  fetched_at     timestamptz not null default now(),
  primary key (arrival_date, market, commodity, variety, grade)
);
create index if not exists mandi_prices_crop_idx on public.mandi_prices (crop, arrival_date desc);

alter table public.mandi_prices enable row level security;
drop policy if exists "prices: everyone can read" on public.mandi_prices;
create policy "prices: everyone can read" on public.mandi_prices for select to anon, authenticated using (true);
grant select on public.mandi_prices to anon, authenticated;

-- portal commodity name/code -> the app's crop (names changed over the years, so both are used)
create or replace function public.crop_of(name text, code int)
returns text language sql immutable as $$
  select coalesce(
    case code when 2 then 'Paddy' when 3 then 'Rice' when 4 then 'Maize' when 5 then 'Jowar'
              when 6 then 'Bengal Gram' when 8 then 'Black Gram' when 49 then 'Red Gram' when 7 then 'Red Gram'
              when 10 then 'Groundnut' when 14 then 'Sunflower' when 123 then 'Castor Seed' when 15 then 'Cotton'
              when 39 then 'Turmeric' when 132 then 'Dry Chillies' when 137 then 'Ajwain' when 74 then 'Jaggery'
              when 23 then 'Onion' when 24 then 'Potato' when 78 then 'Tomato' when 35 then 'Brinjal'
              when 87 then 'Green Chilli' when 154 then 'Cabbage' when 160 then 'Ridge Gourd'
              when 80 then 'Cluster Beans' when 310 then 'Lemon' when 180 then 'Lime' end,
    case regexp_replace(lower(coalesce(name, '')), '[^a-z]', '', 'g')
      when 'paddydhancommon' then 'Paddy' when 'paddycommon' then 'Paddy' when 'rice' then 'Rice'
      when 'maize' then 'Maize' when 'jowarsorghum' then 'Jowar'
      when 'bengalgramgramwhole' then 'Bengal Gram' when 'blackgramurdbeanswhole' then 'Black Gram'
      when 'arharturredgramwhole' then 'Red Gram'
      when 'redgramarharturwhole' then 'Red Gram' when 'redgram' then 'Red Gram'
      when 'groundnut' then 'Groundnut' when 'sunflower' then 'Sunflower' when 'sunflowersunflowerseed' then 'Sunflower'
      when 'castorseed' then 'Castor Seed' when 'cotton' then 'Cotton' when 'turmeric' then 'Turmeric'
      when 'drychillies' then 'Dry Chillies' when 'ajwan' then 'Ajwain' when 'gurjaggery' then 'Jaggery'
      when 'onion' then 'Onion' when 'potato' then 'Potato' when 'tomato' then 'Tomato' when 'brinjal' then 'Brinjal'
      when 'greenchilli' then 'Green Chilli' when 'cabbage' then 'Cabbage'
      when 'ridgeguardtori' then 'Ridge Gourd' when 'ridgegourdtori' then 'Ridge Gourd'
      when 'clusterbeans' then 'Cluster Beans' when 'lemon' then 'Lemon' when 'lime' then 'Lime' end);
$$;

-- weekly view the app reads (week starts on Monday, like the stored data)
create or replace view public.mandi_weekly with (security_invoker = true) as
select crop, district, regexp_replace(market, '\s+APMC$', '') as market,
       date_trunc('week', arrival_date)::date as week,
       percentile_cont(0.5) within group (order by modal_price) as price,
       count(*) as n_reports, max(arrival_date) as last_day
from public.mandi_prices
where crop is not null and modal_price >= 100
group by 1, 2, 3, 4;
grant select on public.mandi_weekly to anon, authenticated;

-- ---------------------------------------------------------------- fetching
create table if not exists private.fetch_queue (
  request_id bigint primary key, kind text not null, day date, created_at timestamptz not null default now());
create table if not exists private.backfill_days (
  day date primary key, status text not null default 'todo', tries int not null default 0, rows int,
  updated_at timestamptz not null default now());
create table if not exists private.fetch_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  kind text, day date, status int, rows int, error text);

create or replace function private.queue_current()
returns void language plpgsql security definer set search_path = public, private as $$
declare rid bigint; k text := (select value from private.config where key = 'datagov_key');
begin
  select net.http_get(
    url := 'https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070',
    params := jsonb_build_object('api-key', k, 'format', 'json', 'limit', '5000',
                                 'filters[state.keyword]', 'Andhra Pradesh'),
    timeout_milliseconds := 120000) into rid;
  insert into private.fetch_queue values (rid, 'current', null);
end $$;

create or replace function private.queue_history(d date)
returns void language plpgsql security definer set search_path = public, private as $$
declare rid bigint; k text := (select value from private.config where key = 'datagov_key');
begin
  select net.http_get(
    url := 'https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24',
    params := jsonb_build_object('api-key', k, 'format', 'json', 'limit', '5000',
                                 'filters[State]', 'Andhra Pradesh', 'filters[Arrival_Date]', to_char(d, 'DD/MM/YYYY')),
    timeout_milliseconds := 120000) into rid;
  insert into private.fetch_queue values (rid, 'history', d);
end $$;

-- read finished responses and store the prices (both resources; their field names differ in case)
create or replace function private.process_responses()
returns void language plpgsql security definer set search_path = public, private as $$
declare q record; r record; n int; body jsonb;
begin
  for q in select f.*, h.status_code, h.content, h.timed_out, h.error_msg
           from private.fetch_queue f left join net._http_response h on h.id = f.request_id
           order by f.created_at loop
    if q.status_code is null and q.error_msg is null and coalesce(q.timed_out, false) = false then
      if q.created_at < now() - interval '15 minutes' then           -- lost: give up on this request
        insert into private.fetch_log(kind, day, status, error) values (q.kind, q.day, null, 'no response');
        update private.backfill_days set status = 'todo', updated_at = now() where day = q.day and status = 'queued';
        delete from private.fetch_queue where request_id = q.request_id;
      end if;
      continue;                                                        -- still waiting
    end if;
    n := 0;
    begin
      if q.status_code = 200 then
        body := q.content::jsonb;
        insert into public.mandi_prices as m (arrival_date, district, market, commodity, commodity_code, variety, grade,
                                              min_price, max_price, modal_price, crop, fetched_at)
        select distinct on (d, mk, cm, va, gr) d, di, mk, cm, cc, va, gr, mn, mx, md, public.crop_of(cm, cc), now()
        from (
          select to_date(coalesce(x->>'arrival_date', x->>'Arrival_Date'), 'DD/MM/YYYY') as d,
                 trim(coalesce(x->>'district', x->>'District')) as di,
                 trim(regexp_replace(coalesce(x->>'market', x->>'Market'), '\s+', ' ', 'g')) as mk,
                 trim(coalesce(x->>'commodity', x->>'Commodity')) as cm,
                 nullif(coalesce(x->>'commodity_code', x->>'Commodity_Code'), '')::int as cc,
                 coalesce(trim(coalesce(x->>'variety', x->>'Variety')), '') as va,
                 coalesce(trim(coalesce(x->>'grade', x->>'Grade')), '') as gr,
                 nullif(coalesce(x->>'min_price', x->>'Min_Price'), '')::numeric as mn,
                 nullif(coalesce(x->>'max_price', x->>'Max_Price'), '')::numeric as mx,
                 nullif(coalesce(x->>'modal_price', x->>'Modal_Price'), '')::numeric as md
          from jsonb_array_elements(coalesce(body->'records', '[]'::jsonb)) x
        ) t
        where d is not null and mk is not null and cm is not null and md is not null and md > 0
        on conflict (arrival_date, market, commodity, variety, grade) do update
          set min_price = excluded.min_price, max_price = excluded.max_price, modal_price = excluded.modal_price,
              district = excluded.district, crop = excluded.crop, fetched_at = now();
        get diagnostics n = row_count;
        insert into private.fetch_log(kind, day, status, rows) values (q.kind, q.day, 200, n);
        update private.backfill_days set status = 'done', rows = n, updated_at = now() where day = q.day;
      else
        insert into private.fetch_log(kind, day, status, error)
          values (q.kind, q.day, q.status_code, left(coalesce(q.error_msg, q.content, 'timed out'), 300));
        update private.backfill_days set status = 'todo', updated_at = now() where day = q.day and status = 'queued';
      end if;
    exception when others then
      insert into private.fetch_log(kind, day, status, error) values (q.kind, q.day, q.status_code, left(sqlerrm, 300));
      update private.backfill_days set status = 'todo', updated_at = now() where day = q.day and status = 'queued';
    end;
    delete from private.fetch_queue where request_id = q.request_id;
  end loop;
end $$;

-- a few backfill days per run (the API is slow, so it is not rushed)
create or replace function private.backfill_step(per_run int default 4)
returns void language plpgsql security definer set search_path = public, private as $$
declare d date;
begin
  for d in select day from private.backfill_days
           where status = 'todo' and tries < 6 order by day desc limit per_run loop
    update private.backfill_days set status = 'queued', tries = tries + 1, updated_at = now() where day = d;
    perform private.queue_history(d);
  end loop;
end $$;

-- days to backfill: from the end of the stored data to today
insert into private.backfill_days (day)
select generate_series(date '2026-04-21', current_date, interval '1 day')::date
on conflict (day) do nothing;

-- ---------------------------------------------------------------- schedule (times in UTC; IST = UTC + 5:30)
select cron.unschedule(jobname) from cron.job
 where jobname in ('mandi-current-1', 'mandi-current-2', 'mandi-recent', 'mandi-process', 'mandi-backfill');
select cron.schedule('mandi-current-1', '30 7 * * *',  $$select private.queue_current()$$);          -- 13:00 IST
select cron.schedule('mandi-current-2', '30 13 * * *', $$select private.queue_current()$$);          -- 19:00 IST
select cron.schedule('mandi-recent',    '30 1 * * *',                                                -- 07:00 IST
  $$insert into private.backfill_days (day) select generate_series(current_date - 3, current_date - 1, interval '1 day')::date
    on conflict (day) do update set status = 'todo', tries = 0$$);
select cron.schedule('mandi-process',   '* * * * *',   $$select private.process_responses()$$);      -- every minute
select cron.schedule('mandi-backfill',  '*/2 * * * *', $$select private.backfill_step(4)$$);         -- every 2 minutes

-- ---------------------------------------------------------------- status for the admin page
create or replace function public.price_feed_status()
returns jsonb language sql stable security definer set search_path = public, private as $$
  select case when public.is_admin() then jsonb_build_object(
    'latest_day',        (select max(arrival_date) from public.mandi_prices),
    'rows_total',        (select count(*) from public.mandi_prices),
    'rows_last_7_days',  (select count(*) from public.mandi_prices where arrival_date > current_date - 7),
    'backfill_done',     (select count(*) from private.backfill_days where status = 'done'),
    'backfill_total',    (select count(*) from private.backfill_days),
    'last_fetch',        (select max(at) from private.fetch_log where status = 200),
    'last_error',        (select error || ' (' || to_char(at, 'DD Mon HH24:MI') || ')' from private.fetch_log
                           where error is not null order by at desc limit 1))
  else null end;
$$;
grant execute on function public.price_feed_status() to authenticated;

-- fetch today's prices once right now
select private.queue_current();
