-- Part 3.5B, applied after provider_layer.sql (same statements as the migrations provider_layer_3_first_seen_basis_catalogue_fix,
-- archive_summary_import and coverage_refresh_status). Safe to run again.

-- first_seen: rows stored before the column existed got their last fetch time; say so
alter table public.mandi_prices add column if not exists first_seen_basis text not null default 'recorded';
update public.mandi_prices set first_seen_basis = 'inferred_from_fetched_at'
 where first_seen < timestamptz '2026-12-18 16:35:10+00' and first_seen_basis = 'recorded';

-- Agmarknet 2.0 commodities (separate function: the first version's lateral alias "x" hid the outer row)
create or replace function private.ingest_agm2_commodities(j jsonb, p text)
returns int language sql security definer set search_path = public, private as $$
  with g as (select (y->>'id') gid, y->>'cmdt_grp_name' gname from jsonb_array_elements(j->'cmdt_group_data') y),
  c as (select coalesce(e->>'cmdt_id', e->>'id') cid, e->>'cmdt_name' cname, e->>'cmdt_group_id' cg from jsonb_array_elements(j->'cmdt_data') e),
  ins as (
    insert into public.source_commodities as t (provider_id, source_id, name, group_name)
    select p, c.cid, c.cname, g.gname from c left join g on g.gid = c.cg where c.cid is not null and c.cname is not null
    on conflict (provider_id, source_id) do update set name = excluded.name, group_name = excluded.group_name, last_seen = now()
    returning 1)
  select count(*)::int from ins;
$$;
-- (ingest_agm2_catalogue calls it with: perform private.ingest_agm2_commodities(j, p);)

-- the full archive summary (12,045 rows), pulled weekly from the published build; count checked
create table if not exists public.price_history_summary (
  provider_id text not null default 'agmarknet_archive',
  commodity text not null, variety text not null, grade text not null, district text not null, market text not null,
  crop text, commodity_code int, n_obs int not null, n_weeks int, first_date date, last_date date,
  last_min numeric, last_max numeric, last_modal numeric, price_unit text not null default 'quintal',
  imported_at timestamptz not null default now(),
  primary key (provider_id, commodity, variety, grade, district, market));
create index if not exists phs_crop_idx on public.price_history_summary (crop, last_date desc);
alter table public.price_history_summary enable row level security;
drop policy if exists "read" on public.price_history_summary;
create policy "read" on public.price_history_summary for select to anon, authenticated using (true);
grant select on public.price_history_summary to anon, authenticated;
create table if not exists private.import_log (id bigint generated always as identity primary key, at timestamptz default now(),
  what text, expected int, stored int, ok boolean, note text);

create or replace function private.ingest_archive_summary(body jsonb)
returns int language plpgsql security definer set search_path = public, private as $$
declare expected int := (body->>'count')::int; got int; stored int;
begin
  if body->'rows' is null or expected is null then raise exception 'schema change: archive_summary.json has no rows/count'; end if;
  got := jsonb_array_length(body->'rows');
  if got <> expected then
    insert into private.import_log(what, expected, stored, ok, note) values ('archive_summary', expected, got, false, 'file truncated');
    raise exception 'archive summary truncated: % of % rows', got, expected;
  end if;
  insert into public.price_history_summary as t (commodity, variety, grade, district, market, crop, n_obs, n_weeks, first_date, last_date,
                                                 last_min, last_max, last_modal, commodity_code, imported_at)
  select r->>0, r->>1, r->>2, r->>3, r->>4, r->>5, (r->>6)::int, (r->>7)::int, (r->>8)::date, (r->>9)::date,
         (r->>10)::numeric, (r->>11)::numeric, (r->>12)::numeric, (r->>13)::int, now()
  from jsonb_array_elements(body->'rows') r
  on conflict (provider_id, commodity, variety, grade, district, market) do update set
    crop = excluded.crop, n_obs = excluded.n_obs, n_weeks = excluded.n_weeks, first_date = excluded.first_date, last_date = excluded.last_date,
    last_min = excluded.last_min, last_max = excluded.last_max, last_modal = excluded.last_modal, commodity_code = excluded.commodity_code,
    imported_at = now();
  select count(*) into stored from public.price_history_summary where provider_id = 'agmarknet_archive';
  insert into private.import_log(what, expected, stored, ok, note) values ('archive_summary', expected, stored, stored >= expected, null);
  if stored < expected then raise exception 'archive summary: stored % of %', stored, expected; end if;
  delete from public.variety_archive where true;
  insert into public.variety_archive (crop, variety, district, market, n_obs, first_date, last_date, n_weeks, last_modal)
  select crop, variety, district, market, sum(n_obs)::int, min(first_date), max(last_date), max(n_weeks),
         (array_agg(last_modal order by last_date desc, n_obs desc))[1]
  from public.price_history_summary where provider_id = 'agmarknet_archive' and crop is not null
  group by crop, variety, district, market;
  perform private.refresh_coverage();
  return stored;
end $$;
create or replace function private.queue_archive_import(url text default 'https://shreyashsp25.github.io/sell-now-or-store-andhra/data/archive_summary.json')
returns void language plpgsql security definer set search_path = public, private as $$
declare rid bigint;
begin
  select net.http_get(url := url, timeout_milliseconds := 120000) into rid;
  insert into private.fetch_queue values (rid, 'archive_import', current_date);
end $$;
select cron.unschedule(jobname) from cron.job where jobname = 'archive-import';
select cron.schedule('archive-import', '30 16 * * 1', $$select private.queue_archive_import()$$);   -- Mon 22:00 IST

-- coverage: one atomic refresh at a time; event-driven after the daily feed, hourly reconciliation
create or replace function private.refresh_status()
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if not pg_try_advisory_xact_lock(735001) then return; end if;
  perform private.refresh_coverage();
  insert into public.recovery_state as s (crop, variety_key, status, detail, attempts, last_attempt, found_at)
  select c.crop, c.variety_key, 'current', 'Reported by Andhra mandis on ' || max(c.last_date), 0, now(), now()
  from public.variety_coverage c where 'Agmarknet live feed' = any(c.sources)
  group by c.crop, c.variety_key having max(c.last_date) >= current_date - 7
  on conflict (crop, variety_key) do update set status = 'current', detail = excluded.detail, last_attempt = now(),
    found_at = case when s.status <> 'current' then now() else s.found_at end;
  update public.recovery_state s set status = 'stale', detail = 'Last Andhra report older than 7 days; re-checked daily', last_attempt = now()
   where s.status = 'current' and not exists (select 1 from public.variety_coverage c where c.crop = s.crop and c.variety_key = s.variety_key
     and 'Agmarknet live feed' = any(c.sources) and c.last_date >= current_date - 7);
end $$;
revoke all on function private.refresh_status() from public, anon, authenticated;
revoke all on function private.refresh_coverage() from public, anon, authenticated;
-- process_responses(): "need_refresh" is set when the daily feed ('current' / 'history') stored new or changed rows and
-- private.refresh_status() is called once after the loop (patched into the function by the migration).
select cron.unschedule(jobname) from cron.job where jobname = 'coverage-refresh';
select cron.schedule('coverage-refresh', '50 * * * *', $$select private.refresh_status()$$);

-- variety candidates daily (review queue only)
select cron.unschedule(jobname) from cron.job where jobname = 'variety-candidates';
select cron.schedule('variety-candidates', '55 14 * * *', $$select private.variety_candidates()$$);

-- admin: retry failed / given-up backfill days now
create or replace function public.admin_retry_failed()
returns int language plpgsql security definer set search_path = public, private as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update private.history_days set status = 'todo', tries = 0, next_try = now(), updated_at = now()
   where status <> 'done' and (tries >= 8 or next_try > now());
  get diagnostics n = row_count;
  update private.backfill_days set status = 'todo', tries = 0, updated_at = now() where status <> 'done' and tries >= 6;
  return n;
end $$;
revoke all on function public.admin_retry_failed() from public, anon;
grant execute on function public.admin_retry_failed() to authenticated;

-- Agmarknet 2.0 commodities compared with the app and with Andhra observations (migration commodity_catalogue_review)
create table if not exists public.commodity_catalogue (
  source_id text primary key, name text not null, group_name text, app_crop text,
  ap_obs bigint not null default 0, ap_markets int not null default 0, ap_first date, ap_last date,
  other_states_last date, status text not null, note text, updated_at timestamptz not null default now());
alter table public.commodity_catalogue enable row level security;
drop policy if exists "read" on public.commodity_catalogue;
create policy "read" on public.commodity_catalogue for select to anon, authenticated using (true);
grant select on public.commodity_catalogue to anon, authenticated;
-- private.refresh_commodity_catalogue(): statuses in_app | andhra_candidate | out_of_scope | national_only (see the migration);
-- weekly cron commodity-catalogue (Mon 03:55 IST). Jaggery: insert into public.crop_names values ('jaggery', 'Jaggery').
