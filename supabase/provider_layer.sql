-- Part 3.5B: provider-independent price layer.
-- Safe to run again (idempotent). Nothing existing is dropped; mandi_prices keeps its key and rows.
--   1. price_providers         registry of every source investigated (public read, no secrets)
--   2. mandi_prices            + provider, resource, revision, first_seen, price category, validation
--      price_revisions         old values whenever a source revises a quote (nothing is overwritten silently)
--   3. private.source_records  raw records exactly as received (live feeds), kept 400 days
--   4. private.history_days    resumable 10-year backfill (data.gov.in variety-wise resource), own queue and cron
--   5. source_markets / source_commodities / source_varieties / source_grades
--                              Agmarknet 2.0 public catalogue (no key), weekly
--   6. process_responses v2    received / valid / inserted / updated / rejected counts, response time, backoff on 429,
--                              HTML and schema-change detection
--   7. crop_quotes()           one-request, consistent snapshot of a crop's recent quotes for the app (no 1,000-row cap)
--   8. ingestion_jobs view     every scheduled job with its real run history (pg_cron) for the admin

-- ------------------------------------------------------------------ 1. provider registry
create table if not exists public.price_providers (
  id text primary key,
  name text not null,
  operator text,
  category text not null,          -- official_api | official_catalogue | official_portal | state_portal | commodity_board
                                   -- | research_redistributor | commercial | community | reference
  price_category text,             -- wholesale_mandi | retail | rythu_bazar | procurement | msp | farmer_reported | none
  url text,
  access_method text,
  auth text,
  licence text,
  commercial_use text,
  cost text,
  rate_limit text,
  frequency text,
  history_from text,
  geo_coverage text,
  commodity_coverage text,
  redistributes text,              -- null = origin of its observations; else the provider it copies
  enabled boolean not null default false,
  priority int not null default 100,   -- lower = preferred
  status text not null,            -- operational | catalogue_only | needs_credentials | blocked | not_reachable
                                   -- | rejected | planned | community
  health text not null default 'unknown',  -- ok | degraded | down | unknown
  last_success timestamptz,
  last_failure timestamptz,
  last_error text,
  last_observation date,
  avg_response_ms int,
  schedule text,
  checked_at date,
  notes text
);
alter table public.price_providers enable row level security;
drop policy if exists "providers: read" on public.price_providers;
create policy "providers: read" on public.price_providers for select to anon, authenticated using (true);
drop policy if exists "providers: admin write" on public.price_providers;
create policy "providers: admin write" on public.price_providers for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.price_providers to anon, authenticated;
grant insert, update, delete on public.price_providers to authenticated;

-- ------------------------------------------------------------------ 2. observation columns + revisions
alter table public.mandi_prices add column if not exists provider_id text not null default 'agmarknet_datagov';
alter table public.mandi_prices add column if not exists source_resource text;
alter table public.mandi_prices add column if not exists revision int not null default 0;
alter table public.mandi_prices add column if not exists first_seen timestamptz;
alter table public.mandi_prices add column if not exists price_category text not null default 'wholesale_mandi';
alter table public.mandi_prices add column if not exists validation text not null default 'ok';
update public.mandi_prices set first_seen = fetched_at where first_seen is null;
alter table public.mandi_prices alter column first_seen set default now();
create index if not exists mandi_prices_date_idx on public.mandi_prices (arrival_date desc);
create index if not exists mandi_prices_market_idx on public.mandi_prices (market, arrival_date desc);

create table if not exists public.price_revisions (
  id bigint generated always as identity primary key,
  provider_id text, arrival_date date, market text, commodity text, variety text, grade text,
  old_district text, new_district text,
  old_min numeric, old_max numeric, old_modal numeric,
  new_min numeric, new_max numeric, new_modal numeric,
  old_fetched_at timestamptz, revised_at timestamptz not null default now());
alter table public.price_revisions enable row level security;
drop policy if exists "revisions: admin read" on public.price_revisions;
create policy "revisions: admin read" on public.price_revisions for select to authenticated using (public.is_admin());
grant select on public.price_revisions to authenticated;

create or replace function private.mandi_prices_revise() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  new.first_seen := coalesce(old.first_seen, old.fetched_at);
  if (old.min_price, old.max_price, old.modal_price) is distinct from (new.min_price, new.max_price, new.modal_price) then
    insert into public.price_revisions (provider_id, arrival_date, market, commodity, variety, grade, old_district, new_district,
                                        old_min, old_max, old_modal, new_min, new_max, new_modal, old_fetched_at)
    values (old.provider_id, old.arrival_date, old.market, old.commodity, old.variety, old.grade, old.district, new.district,
            old.min_price, old.max_price, old.modal_price, new.min_price, new.max_price, new.modal_price, old.fetched_at);
    new.revision := old.revision + 1;
  end if;
  return new;
end $$;
drop trigger if exists mandi_prices_revise on public.mandi_prices;
create trigger mandi_prices_revise before update on public.mandi_prices for each row execute function private.mandi_prices_revise();

-- ------------------------------------------------------------------ 3. raw layer
create table if not exists private.source_records (
  provider_id text not null, resource text, rec_hash text not null, rec jsonb not null,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  primary key (provider_id, rec_hash));
create index if not exists source_records_seen_idx on private.source_records (first_seen);

-- ------------------------------------------------------------------ fetch log: richer counts
alter table private.fetch_log add column if not exists provider_id text;
alter table private.fetch_log add column if not exists received int;
alter table private.fetch_log add column if not exists valid int;
alter table private.fetch_log add column if not exists inserted int;
alter table private.fetch_log add column if not exists updated int;
alter table private.fetch_log add column if not exists rejected int;
alter table private.fetch_log add column if not exists duplicates int;
alter table private.fetch_log add column if not exists response_ms int;
create index if not exists fetch_log_at_idx on private.fetch_log (at desc);

-- ------------------------------------------------------------------ 4. 10-year backfill (separate from the daily feed)
create table if not exists private.history_days (
  day date primary key, status text not null default 'todo', tries int not null default 0,
  rows int, received int, next_try timestamptz not null default now(), updated_at timestamptz not null default now());
insert into private.history_days (day)
select generate_series(date '2016-12-18', date '2026-04-20', interval '1 day')::date
on conflict (day) do nothing;

create or replace function private.queue_history(d date, k text default 'history')
returns void language plpgsql security definer set search_path = public, private as $$
declare rid bigint; api text := (select value from private.config where key = 'datagov_key');
begin
  select net.http_get(
    url := 'https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24',
    params := jsonb_build_object('api-key', api, 'format', 'json', 'limit', '5000', 'offset', '0',
                                 'filters[State]', 'Andhra Pradesh', 'filters[Arrival_Date]', to_char(d, 'DD/MM/YYYY')),
    timeout_milliseconds := 120000) into rid;
  insert into private.fetch_queue values (rid, k, d);
end $$;
drop function if exists private.queue_history(date);

-- a failed or lost day goes back to the queue with a growing wait (30 min after HTTP 429 "too many requests")
create or replace function private.mark_day_failed(k text, d date, status int)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if k = 'history' then
    update private.backfill_days set status = 'todo', updated_at = now() where day = d and status = 'queued';
  elsif k = 'hist10' then
    update private.history_days set status = 'todo', updated_at = now(),
           next_try = now() + case when status = 429 then interval '30 minutes' else interval '10 minutes' * greatest(tries, 1) end
     where day = d;
  end if;
end $$;

create or replace function private.history_step(per_run int default 3)
returns void language plpgsql security definer set search_path = public, private as $$
declare d date;
begin
  -- never crowd the daily feed: wait while the shared queue is busy
  if (select count(*) from private.fetch_queue) > 8 then return; end if;
  for d in select day from private.history_days
           where status = 'todo' and tries < 8 and next_try <= now() order by day desc limit per_run loop
    update private.history_days set status = 'queued', tries = tries + 1, updated_at = now() where day = d;
    perform private.queue_history(d, 'hist10');
  end loop;
end $$;

-- days that came back empty or far thinner than their neighbours are fetched again (at most weekly, 8 tries);
-- a quiet Sunday or holiday is not a gap: only days below 30 % of the median of the surrounding 15 weekdays count
create or replace function private.history_gaps()
returns int language plpgsql security definer set search_path = public, private as $$
declare n int;
begin
  with s as (
    select h.day, h.rows,
           (select percentile_cont(0.5) within group (order by x.rows) from private.history_days x
             where x.day between h.day - 15 and h.day + 15 and x.status = 'done' and extract(isodow from x.day) < 7) med
    from private.history_days h where h.status = 'done' and extract(isodow from h.day) < 7)
  update private.history_days h set status = 'todo', next_try = now()
    from s where s.day = h.day and h.tries < 8 and s.med >= 20 and coalesce(s.rows, 0) < 0.3 * s.med
     and h.updated_at < now() - interval '7 days';
  get diagnostics n = row_count;
  return n;
end $$;

-- ------------------------------------------------------------------ 5. Agmarknet 2.0 public catalogue
alter table public.master_review drop constraint if exists master_review_kind_check;
alter table public.master_review add constraint master_review_kind_check check (kind = any (array['market_name', 'district_name',
  'market_district_conflict', 'commodity_name', 'market_unplaced', 'committee_unplaced', 'catalogue_market_missing',
  'variety_match', 'market_location', 'suspicious_price']));
create table if not exists public.source_markets (
  provider_id text not null, source_id text not null, state text, district text, name text not null,
  market_id text, district_lgd text, match_basis text,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  primary key (provider_id, source_id));
create table if not exists public.source_commodities (
  provider_id text not null, source_id text not null, name text not null, group_name text,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(), primary key (provider_id, source_id));
create table if not exists public.source_varieties (
  provider_id text not null, source_id text not null, name text not null, commodity_ids int[],
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(), primary key (provider_id, source_id));
create table if not exists public.source_grades (
  provider_id text not null, source_id text not null, name text not null, commodity_ids int[],
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(), primary key (provider_id, source_id));
do $$ declare t text; begin
  foreach t in array array['source_markets', 'source_commodities', 'source_varieties', 'source_grades'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "read" on public.%I', t);
    execute format('create policy "read" on public.%I for select to anon, authenticated using (true)', t);
    execute format('grant select on public.%I to anon, authenticated', t);
  end loop;
end $$;

create or replace function private.queue_agm2_catalogue()
returns void language plpgsql security definer set search_path = public, private as $$
declare rid bigint;
begin
  select net.http_get(url := 'https://api.agmarknet.gov.in/v1/daily-price-arrival/filters', timeout_milliseconds := 60000) into rid;
  insert into private.fetch_queue values (rid, 'agm2_catalogue', current_date);
end $$;

create or replace function private.ingest_agm2_catalogue(body jsonb)
returns int language plpgsql security definer set search_path = public, private as $$
declare j jsonb := body->'data'; n int; p text := 'agmarknet2_catalogue';
begin
  if j is null or j->'market_data' is null then raise exception 'schema change: no data.market_data'; end if;
  create temp table if not exists _st (id int, name text) on commit drop;
  create temp table if not exists _di (id int, state_id int, name text) on commit drop;
  delete from _st; delete from _di;
  insert into _st select (x->>'state_id')::int, x->>'state_name' from jsonb_array_elements(j->'state_data') x;
  insert into _di select (x->>'id')::int, (x->>'state_id')::int, x->>'district_name' from jsonb_array_elements(j->'district_data') x;
  insert into public.source_markets as t (provider_id, source_id, state, district, name)
  select p, x->>'id', s.name, d.name, regexp_replace(trim(x->>'mkt_name'), '\s+', ' ', 'g')
  from jsonb_array_elements(j->'market_data') x
  left join _st s on s.id = (x->>'state_id')::int left join _di d on d.id = (x->>'district_id')::int
  where x->>'state_id' is not null
  on conflict (provider_id, source_id) do update set state = excluded.state, district = excluded.district, name = excluded.name, last_seen = now();
  get diagnostics n = row_count;
  insert into public.source_commodities as t (provider_id, source_id, name, group_name)
  select p, coalesce(x->>'cmdt_id', x->>'id'), x->>'cmdt_name', g.x->>'cmdt_grp_name'
  from jsonb_array_elements(j->'cmdt_data') x
  left join lateral (select y x from jsonb_array_elements(j->'cmdt_group_data') y where (y->>'id') = (x->>'cmdt_group_id') limit 1) g on true
  where coalesce(x->>'cmdt_id', x->>'id') is not null and x->>'cmdt_name' is not null
  on conflict (provider_id, source_id) do update set name = excluded.name, group_name = excluded.group_name, last_seen = now();
  insert into public.source_varieties as t (provider_id, source_id, name, commodity_ids)
  select p, x->>'id', x->>'variety_name',
         case jsonb_typeof(x->'cmdt_id') when 'array' then array(select jsonb_array_elements_text(x->'cmdt_id')::int)
                                         when 'number' then array[(x->>'cmdt_id')::int] end
  from jsonb_array_elements(j->'variety_data') x where (x->>'id')::int < 100000 and x->>'variety_name' is not null
  on conflict (provider_id, source_id) do update set name = excluded.name, commodity_ids = excluded.commodity_ids, last_seen = now();
  insert into public.source_grades as t (provider_id, source_id, name, commodity_ids)
  select p, x->>'grade_id', x->>'grade_name',
         case jsonb_typeof(x->'cmdt_id') when 'array' then array(select jsonb_array_elements_text(x->'cmdt_id')::int)
                                         when 'number' then array[(x->>'cmdt_id')::int] end
  from jsonb_array_elements(j->'grade_data') x where (x->>'grade_id')::int < 100000 and x->>'grade_name' is not null
  on conflict (provider_id, source_id) do update set name = excluded.name, commodity_ids = excluded.commodity_ids, last_seen = now();
  -- match Andhra catalogue markets to the directory (same names the daily feed uses) and their district to LGD
  update public.source_markets sm set
    market_id = coalesce(public.market_id_of(sm.name, sm.district), sm.market_id),
    district_lgd = (select g.lgd_code from public.geo_districts g where lower(g.name) = lower(sm.district)
                    union all select a.district_lgd from public.geo_district_aliases a where lower(a.alias) = lower(sm.district) and a.district_lgd is not null
                    limit 1),
    match_basis = case when public.market_id_of(sm.name, sm.district) is not null then 'market_alias' else 'unmatched' end
  where sm.provider_id = p and sm.state = 'Andhra Pradesh';
  -- conflicts between the directory's district and Agmarknet's go to the review queue (nothing is changed automatically)
  insert into public.master_review as r (kind, value, detail)
  select 'market_district_conflict', sm.market_id,
         jsonb_build_object('market', sm.name, 'agmarknet2_district', sm.district, 'agmarknet2_lgd', sm.district_lgd, 'directory_lgd', m.district_lgd)
  from public.source_markets sm join public.markets m on m.id = sm.market_id
  where sm.provider_id = p and sm.state = 'Andhra Pradesh' and sm.district_lgd is not null and m.district_lgd is not null
    and m.district_lgd <> sm.district_lgd
  on conflict do nothing;
  -- unmatched Andhra catalogue markets: official names the directory lacks -> review (added only after a check)
  insert into public.master_review as r (kind, value, detail)
  select 'catalogue_market_missing', sm.source_id, jsonb_build_object('market', sm.name, 'district', sm.district, 'lgd', sm.district_lgd)
  from public.source_markets sm where sm.provider_id = p and sm.state = 'Andhra Pradesh' and sm.market_id is null
  on conflict do nothing;
  return n;
end $$;

-- ------------------------------------------------------------------ 6. process responses v2
create or replace function private.process_responses()
returns void language plpgsql security definer set search_path = public, private as $$
declare q record; body jsonb; prov text; res text; ms int;
        recv int; val int; dist int; ins int; upd int;
begin
  for q in select f.*, h.status_code, h.content, h.timed_out, h.error_msg, h.created as resp_at
           from private.fetch_queue f left join net._http_response h on h.id = f.request_id
           order by f.created_at loop
    prov := case q.kind when 'agm2_catalogue' then 'agmarknet2_catalogue' when 'archive_import' then 'agmarknet_archive'
                        when 'discover' then 'agmarknet_datagov_allindia' else 'agmarknet_datagov' end;
    res := case when q.kind in ('current', 'discover') then '9ef84268-d588-465a-a308-a864a43d0070'
                when q.kind in ('history', 'hist10') then '35985678-0d79-46b4-9ed6-6f13308a1d24' end;
    if q.status_code is null and q.error_msg is null and coalesce(q.timed_out, false) = false then
      if q.created_at < now() - interval '15 minutes' then           -- lost: give up on this request
        insert into private.fetch_log(kind, day, status, error, provider_id) values (q.kind, q.day, null, 'no response', prov);
        perform private.mark_day_failed(q.kind, q.day, null);
        delete from private.fetch_queue where request_id = q.request_id;
      end if;
      continue;
    end if;
    ms := greatest(0, (extract(epoch from (q.resp_at - q.created_at)) * 1000)::int);
    recv := null; val := null; dist := null; ins := 0; upd := 0;
    begin
      if q.status_code = 200 and left(ltrim(coalesce(q.content, '')), 1) not in ('{', '[') then
        raise exception 'unexpected non-JSON response: %', left(regexp_replace(q.content, '\s+', ' ', 'g'), 80);
      end if;
      if q.status_code = 200 and q.kind = 'discover' then
        ins := private.ingest_discovery(q.content::jsonb);
        insert into private.fetch_log(kind, day, status, rows, provider_id, response_ms) values (q.kind, current_date, 200, ins, prov, ms);
      elsif q.status_code = 200 and q.kind = 'agm2_catalogue' then
        ins := private.ingest_agm2_catalogue(q.content::jsonb);
        insert into private.fetch_log(kind, day, status, rows, received, provider_id, response_ms) values (q.kind, q.day, 200, ins, ins, prov, ms);
      elsif q.status_code = 200 and q.kind = 'archive_import' then
        ins := private.ingest_archive_summary(q.content::jsonb);
        insert into private.fetch_log(kind, day, status, rows, received, provider_id, response_ms) values (q.kind, q.day, 200, ins, ins, prov, ms);
      elsif q.status_code = 200 then
        body := q.content::jsonb;
        if not (body ? 'records') then raise exception 'schema change: no "records" field'; end if;
        recv := jsonb_array_length(body->'records');
        -- layer 1: the records exactly as received (live feeds; the 10-year backfill keeps every field in mandi_prices)
        if q.kind in ('current', 'history') then
          insert into private.source_records as s (provider_id, resource, rec_hash, rec)
          select prov, res, md5(x::text), x from jsonb_array_elements(body->'records') x
          on conflict (provider_id, rec_hash) do update set last_seen = now();
        end if;
        create temp table if not exists _rows (d date, di text, mk text, cm text, cc int, va text, gr text, mn numeric, mx numeric, md numeric) on commit drop;
        delete from _rows;
        insert into _rows
        select to_date(coalesce(x->>'arrival_date', x->>'Arrival_Date'), 'DD/MM/YYYY'),
               trim(coalesce(x->>'district', x->>'District')),
               trim(regexp_replace(coalesce(x->>'market', x->>'Market'), '\s+', ' ', 'g')),
               trim(coalesce(x->>'commodity', x->>'Commodity')),
               nullif(coalesce(x->>'commodity_code', x->>'Commodity_Code'), '')::int,
               coalesce(trim(coalesce(x->>'variety', x->>'Variety')), ''),
               coalesce(trim(coalesce(x->>'grade', x->>'Grade')), ''),
               nullif(coalesce(x->>'min_price', x->>'Min_Price'), '')::numeric,
               nullif(coalesce(x->>'max_price', x->>'Max_Price'), '')::numeric,
               nullif(coalesce(x->>'modal_price', x->>'Modal_Price'), '')::numeric
        from jsonb_array_elements(body->'records') x;
        -- rejected: no date / market / commodity, or no positive modal price; a date in the future is also rejected
        delete from _rows where d is null or mk is null or cm is null or md is null or md <= 0 or d > current_date + 1;
        select count(*), count(distinct (d, mk, cm, va, gr)) into val, dist from _rows;
        with up as (
          insert into public.mandi_prices as m (arrival_date, district, market, commodity, commodity_code, variety, grade,
                                                min_price, max_price, modal_price, crop, fetched_at, provider_id, source_resource, validation)
          select distinct on (d, mk, cm, va, gr) d, di, mk, cm, cc, va, gr, mn, mx, md, public.crop_of(cm, cc), now(), prov, res,
                 case when mn is not null and mx is not null and (mn > md or md > mx) then 'min_modal_max_order' else 'ok' end
          from _rows order by d, mk, cm, va, gr, di desc
          on conflict (arrival_date, market, commodity, variety, grade) do update
            set min_price = excluded.min_price, max_price = excluded.max_price, modal_price = excluded.modal_price,
                district = excluded.district, crop = excluded.crop, fetched_at = now(), validation = excluded.validation,
                source_resource = coalesce(m.source_resource, excluded.source_resource)
            where (m.min_price, m.max_price, m.modal_price, m.district) is distinct from
                  (excluded.min_price, excluded.max_price, excluded.modal_price, excluded.district)
          returning (xmax = 0) as is_new)
        select count(*) filter (where is_new), count(*) filter (where not is_new) into ins, upd from up;
        insert into private.fetch_log(kind, day, status, rows, provider_id, received, valid, inserted, updated, rejected, duplicates, response_ms)
          values (q.kind, q.day, 200, ins + upd, prov, recv, val, ins, upd, recv - val, val - dist, ms);
        if q.kind = 'history' then
          update private.backfill_days set status = 'done', rows = dist, updated_at = now() where day = q.day;
        elsif q.kind = 'hist10' then
          update private.history_days set status = 'done', rows = dist, received = recv, updated_at = now() where day = q.day;
        end if;
        -- Andhra variety names the catalogue cannot place go to the discovery list (handled by recover_gaps)
        insert into public.discovered_names as t (kind, state, commodity, variety, crop, first_seen, last_seen, n)
        select 'variety', 'Andhra Pradesh', r.cm, r.va, public.crop_of(r.cm, r.cc), min(r.d), max(r.d), count(*)
        from _rows r where public.crop_of(r.cm, r.cc) is not null and public.variety_key(public.crop_of(r.cm, r.cc), r.va) like 'raw:%'
        group by r.cm, r.va, public.crop_of(r.cm, r.cc)
        on conflict (kind, state, commodity, variety) do update set last_seen = greatest(t.last_seen, excluded.last_seen),
          first_seen = least(t.first_seen, excluded.first_seen), n = t.n + excluded.n;
      else
        insert into private.fetch_log(kind, day, status, error, provider_id, response_ms)
          values (q.kind, q.day, q.status_code, left(coalesce(q.error_msg, q.content, 'timed out'), 300), prov, ms);
        perform private.mark_day_failed(q.kind, q.day, q.status_code);
      end if;
    exception when others then
      insert into private.fetch_log(kind, day, status, error, provider_id, response_ms) values (q.kind, q.day, q.status_code, left(sqlerrm, 300), prov, ms);
      perform private.mark_day_failed(q.kind, q.day, q.status_code);
    end;
    delete from private.fetch_queue where request_id = q.request_id;
  end loop;
end $$;

-- ------------------------------------------------------------------ 7. the app's read: one request, whole snapshot
-- Returns every clean quote of a crop in the window as compact arrays [date, market, district, variety, grade, min, max, modal].
-- A function returning one json value is not cut at the API's 1,000-row limit, and one statement sees one snapshot
-- (no row missed or repeated when the feed writes while the app reads).
create or replace function public.crop_quotes(p_crop text, p_days int default 45)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(arrival_date, market, district, variety, grade, min_price, max_price, modal_price)
                            order by arrival_date desc, market, variety, grade), '[]'::jsonb)
  from public.mandi_prices_clean
  where crop = p_crop and arrival_date >= current_date - least(greatest(p_days, 1), 400) and modal_price >= 100;
$$;
grant execute on function public.crop_quotes(text, int) to anon, authenticated;

-- ------------------------------------------------------------------ 8. scheduled jobs with their real history
create or replace view public.ingestion_jobs with (security_invoker = false) as
select j.jobname, j.schedule, 'UTC (pg_cron, Supabase)' as time_zone, j.active,
       r.last_run, r.last_ok, r.last_status, r.runs_7d, r.failed_7d, r.avg_ms
from cron.job j
left join lateral (
  select max(d.start_time) last_run, max(d.start_time) filter (where d.status = 'succeeded') last_ok,
         (array_agg(d.status order by d.start_time desc))[1] last_status,
         count(*) filter (where d.start_time > now() - interval '7 days') runs_7d,
         count(*) filter (where d.status = 'failed' and d.start_time > now() - interval '7 days') failed_7d,
         round(avg(extract(epoch from (d.end_time - d.start_time)) * 1000) filter (where d.start_time > now() - interval '7 days'))::int avg_ms
  from cron.job_run_details d where d.jobid = j.jobid) r on true
where public.is_admin();
grant select on public.ingestion_jobs to authenticated;

create or replace view public.ingestion_log with (security_invoker = false) as
select id, at, kind, day, provider_id, status, received, valid, inserted, updated, rejected, duplicates, rows, response_ms, error
from private.fetch_log where public.is_admin();
grant select on public.ingestion_log to authenticated;

create or replace view public.backfill_progress with (security_invoker = false) as
select 'history_2016_2026' as job, count(*) days, count(*) filter (where status = 'done') done,
       count(*) filter (where status = 'todo') todo, count(*) filter (where status = 'queued') queued,
       count(*) filter (where tries >= 8 and status <> 'done') given_up, sum(rows) rows_stored,
       min(day) filter (where status = 'done') oldest_done, max(updated_at) last_update
from private.history_days
union all
select 'recent_days', count(*), count(*) filter (where status = 'done'), count(*) filter (where status = 'todo'),
       count(*) filter (where status = 'queued'), count(*) filter (where tries >= 6 and status <> 'done'), sum(rows),
       min(day) filter (where status = 'done'), max(updated_at)
from private.backfill_days;
grant select on public.backfill_progress to anon, authenticated;

-- provider health from the log (last 7 days)
create or replace function private.provider_health_refresh()
returns void language plpgsql security definer set search_path = public, private as $$
begin
  update public.price_providers p set
    last_success = s.last_ok, last_failure = s.last_fail, last_error = s.last_err, avg_response_ms = s.avg_ms,
    health = case when s.last_ok is null then 'unknown'
                  when s.last_fail > s.last_ok then 'degraded'
                  when s.last_ok < now() - interval '2 days' then 'down' else 'ok' end
  from (select provider_id, max(at) filter (where status = 200) last_ok, max(at) filter (where status is distinct from 200) last_fail,
               (array_agg(error order by at desc) filter (where status is distinct from 200))[1] last_err,
               round(avg(response_ms))::int avg_ms
        from private.fetch_log where at > now() - interval '7 days' and provider_id is not null group by 1) s
  where s.provider_id = p.id;
  update public.price_providers set last_observation = (select max(arrival_date) from public.mandi_prices) where id = 'agmarknet_datagov';
  update public.price_providers set last_observation = (select max(arrival_date) from public.reference_prices) where id = 'agmarknet_datagov_allindia';
  delete from private.source_records where first_seen < now() - interval '400 days';
end $$;

-- ------------------------------------------------------------------ schedule (UTC; IST = UTC + 5:30)
select cron.unschedule(jobname) from cron.job
 where jobname in ('history-backfill', 'history-gaps', 'agm2-catalogue', 'coverage-refresh', 'provider-health', 'mandi-current-3', 'mandi-current-4');
select cron.schedule('history-backfill', '* * * * *',   $$select private.history_step(6)$$);         -- every minute, up to 6 days (data.gov.in: no 429 seen)
select cron.schedule('history-gaps',     '50 21 * * 0', $$select private.history_gaps()$$);          -- Mon 03:20 IST
select cron.schedule('agm2-catalogue',   '5 22 * * 0',  $$select private.queue_agm2_catalogue()$$);  -- Mon 03:35 IST
select cron.schedule('provider-health',  '*/30 * * * *', $$select private.provider_health_refresh()$$);
-- extra current-feed checks during trading hours (10:00, 11:30, 16:00 IST); the feed is a daily table that fills
-- through the day, so more often than this only repeats unchanged rows (unchanged rows are no longer rewritten)
select cron.schedule('mandi-current-3', '30 4 * * *',  $$select private.queue_current()$$);
select cron.schedule('mandi-current-4', '0 6,10 * * *', $$select private.queue_current()$$);
