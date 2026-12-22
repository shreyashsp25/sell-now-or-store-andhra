-- Prompt 3, applied after external_seed.sql (19 Dec 2026). Fixes found while verifying real ingestion, and additions.
-- Each in-place patch below was applied with a DO block that rewrites the live function text (pg_get_functiondef + replace)
-- and raises 'patch failed' if the expected text is missing; the replacements are listed here so the change is reviewable.

-- 1. private.ext_step: record variable "s" clashed with a table alias (cron error "column reference s.id is ambiguous");
--    work items now fair-scheduled: at most one in flight per source (Comtrade preview: ~1 call/s; GDELT: 1 per 5 s).
create or replace function private.ext_step(max_new int default 6) returns void
language plpgsql security definer set search_path = public, private as $$
declare s record; t record; n int := 0; nrep int;
begin
  update private.ext_tasks e set status = case when tries >= 6 then 'failed' else 'todo' end, updated_at = now()
  where status = 'queued' and updated_at < now() - interval '20 minutes'
    and not exists (select 1 from private.fetch_queue f where f.kind = 'ext' and f.ref = e.source_id || '|' || e.task_key);
  for s in select * from public.ext_sources where enabled and access = 'pg_net' and next_run <= now() order by next_run limit max_new loop
    select count(*) into nrep from private.ext_tasks where source_id = s.id and status = 'repeat';
    if nrep > 0 then
      select * into t from private.ext_tasks where source_id = s.id and status = 'repeat' order by updated_at limit 1;
      perform private.ext_queue(s.id, t.task_key);
      update public.ext_sources set next_run = now() + s.refresh / nrep where id = s.id;
    elsif s.parser not in ('openmeteo_archive', 'modis_ndvi', 'apy', 'geocode', 'comtrade') then
      perform private.ext_queue(s.id, '');
      update public.ext_sources set next_run = now() + s.refresh where id = s.id;
    else
      update public.ext_sources set next_run = now() + s.refresh where id = s.id;
    end if;
    n := n + 1;
  end loop;
  for t in select * from (select distinct on (e.source_id) e.source_id, e.task_key, e.priority from private.ext_tasks e join public.ext_sources es on es.id = e.source_id
                          where e.status = 'todo' and e.next_try <= now() and es.enabled and es.parser <> 'gdelt'
                            and not exists (select 1 from private.fetch_queue f where f.kind = 'ext' and f.ref like e.source_id || '|%')
                          order by e.source_id, e.priority, e.task_key) z
           order by priority limit greatest(0, max_new - n) loop
    perform private.ext_queue(t.source_id, t.task_key);
  end loop;
  update public.trade_policy set status = 'expired' where status in ('announced', 'approved', 'active') and expiry is not null and expiry < current_date;
end $$;

-- 2. private.ext_ingest patches:
--    task key: substr(p_ref, length(split_part(p_ref, '|', 1)) + 2)   (keys such as 'D:Guntur|2016' contain '|')
--    APY: area/production cast only when numeric ('NA' in the source -> no value, never 0)
--    FAO: line filter '^\d{4}-\d{2},\d' (the '2014-2016=100' header line was read as a date)
--    PIB: BOM stripped with ltrim(p_content, chr(65279) ...); RSS is served in Hindi -> Hindi words added to ext_classify
--    geocode: same district (admin2) first, then largest population (a same-named village had been picked for Markapuram
--             and Parvathipuram); on conflict the coordinates are corrected; lgd stored
--    new branch: when 'dgft_html' then n := private.ext_dgft(src, p_content, coalesce(t.params->>'label', 'Notification'))
--    ext_json: n := n + private.ext_json_extras(j)  (relevance, series map, CI-collected news)
-- 3. private.ext_queue: FAO URL -> https://www.fao.org/media/docs/worldfoodsituationlibraries/wfs-library/food_price_indices_data.csv
--    (the old fileadmin CSV still answers 200 but stopped in Mar 2018: detected as stale); 'dgft_html' branch.
-- 4. private.ext_classify: export_policy / import_policy event types ("amendment in export policy", "free to prohibited"),
--    'amendment' counts as announced, Hindi crop/measure words (प्याज, गेहूं, धान, चावल, कपास, मिर्च, हल्दी, न्यूनतम समर्थन मूल्य, खरीद, निर्यात, आयात ...).
-- 5. private.ext_add_event: official releases are also kept only when about farming, trade or weather.
-- 6. private.ext_roll: the 28 current districts get their own weather history from 2022 (formed April 2022); NDVI only for the
--    13 older district windows (storage).
-- 7. public.market_signals(p_crop, p_district, p_lgd): weather for the current district HQ ('N:<lgd>') when the server has it;
--    official events from DGFT labelled with the notification number.

alter table public.ext_events add column if not exists hs_codes text[] not null default '{}';
alter table public.ext_events add column if not exists notification_id text;

-- DGFT notification / public notice / trade notice tables (server-rendered HTML): one row per notice, HS codes mapped to crops
create or replace function private.ext_dgft(p_source text, p_html text, p_kind text) returns int language plpgsql as $$
declare r record; n int := 0; rows_seen int := 0; codes text[]; crops text[]; h text; k text;
begin
  for r in select m[1] no, m[2] yr, regexp_replace(m[3], '\s+', ' ', 'g') subject, to_date(m[4], 'DD/MM/YYYY') d, m[5] url
           from unnest(string_to_array(p_html, '<tr>')) row_html,
                regexp_match(row_html, '^\s*<td>\d+</td>\s*<td>([^<]{1,40})</td>\s*<td>([^<]{0,20})</td>\s*<td>([^<]+)</td>\s*<td>(\d{2}/\d{2}/\d{4})</td>.*href="([^"]+\.pdf)"') m
           where m is not null loop
    rows_seen := rows_seen + 1;
    r.subject := regexp_replace(r.subject, '(\d{4})\s(\d{2})(?:\s(\d{2}))?', '\1\2\3', 'g');
    select coalesce(array_agg(distinct x[1]), '{}') into codes
    from regexp_matches(r.subject, '(?:HS|Exim|ITC|[Cc]ode|[Hh]eading|[Cc]hapter)[^0-9]{0,30}(\d{4,8})', 'g') x where x[1] !~ '^(19|20)\d\d$';
    select coalesce(array_agg(distinct hc.crop), '{}') into crops from public.hs_codes hc, unnest(codes) cd
      where length(cd) >= 4 and (cd like hc.hs_code || '%' or hc.hs_code like cd || '%');
    h := md5(r.url); k := private.ext_title_key('DGFT ' || p_kind || ' ' || r.no || ' ' || r.subject);
    if exists (select 1 from public.ext_events where source_id = p_source and notification_id = 'DGFT ' || p_kind || ' ' || r.no) then
      update public.ext_events set supporting_urls = array(select distinct u from unnest(supporting_urls || replace(r.url, ' ', '%20')) u), dup_count = dup_count + 1
      where source_id = p_source and notification_id = 'DGFT ' || p_kind || ' ' || r.no and url_hash <> h and not (replace(r.url, ' ', '%20') = any(supporting_urls));
    elsif not exists (select 1 from public.ext_events where url_hash = h) then
      insert into public.ext_events (source_id, kind, event_type, title, url, url_hash, title_key, published_at, effective_from, status, verification,
                                     commodities, countries, states, exposure, hs_codes, notification_id)
      select p_source, 'policy', c2.event_type, left('DGFT ' || p_kind || ' ' || r.no || ': ' || r.subject, 400), replace(r.url, ' ', '%20'), h, k,
             r.d::timestamptz, r.d, 'announced', 'official',
             (select coalesce(array_agg(distinct e), '{}') from unnest(c2.commodities || crops) e), array['India'], c2.states,
             case when cardinality(c2.exposure) = 0 then array['trade'] else c2.exposure end, codes, 'DGFT ' || p_kind || ' ' || r.no
      from private.ext_classify(r.subject) c2;
      n := n + 1;
    end if;
  end loop;
  if rows_seen = 0 then raise exception 'schema change: no notification rows parsed'; end if;
  return n;
end $$;
-- source 'dgft_notices' (pg_net, parser dgft_html, every 30 min) with repeat tasks: notification, public-notice, trade-notice

create or replace function private.ext_json_extras(j jsonb) returns int language plpgsql as $$
declare n int := 0; x jsonb;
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
  for x in select * from jsonb_array_elements(coalesce(j->'events', '[]')) loop
    n := n + private.ext_add_event(x->>0, x->>1, x->>2, x->>3, (x->>4)::timestamptz, coalesce(x->>5, 'unverified'));
  end loop;
  if jsonb_array_length(coalesce(j->'events', '[]')) > 0 then
    update public.ext_sources set last_success = now(), status = 'ok', fail_count = 0, last_observation = current_date,
           note = regexp_replace(coalesce(note, ''), ' \(last via CI\)', '') || ' (last via CI)' where id = 'gdelt_news';
  end if;
  return n;
end $$;

-- private archive: token check usable only by the service role (the archive-store edge function); never by the app
create or replace function public.archive_token_ok(p_token text) returns boolean language sql stable security definer set search_path = private as $$
  select p_token is not null and length(p_token) >= 32 and p_token = (select value from private.config where key = 'archive_token')
$$;
revoke all on function public.archive_token_ok(text) from public, anon, authenticated;
grant execute on function public.archive_token_ok(text) to service_role;
-- token-gated read-only export used to build the Parquet archive: public.archive_interstate_raw / archive_interstate_manifest
-- (see interstate_archive_export migration); private.archive_v1 = verified v1 manifest; private.cleanup_scope_v1 = proposal only.

-- coverage summary for LIVE_DATA_COVERAGE.csv and the admin page (aggregates only)
-- public.ext_coverage() returns observations / weather / events / policy / calendar / sources / tasks summaries.

-- storage safeguard (19 Dec 2026): cron job 'interstate-backfill' paused (cron.alter_job active := false) while the database
-- is above the free plan's size; resume with: select cron.alter_job(jobid, active := true) from cron.job where jobname = 'interstate-backfill';

-- 22 Dec 2026 follow-up (applied):
-- ext_json branch / ext_json_extras: loop-variable vs alias name clash ("column reference x is ambiguous") fixed (alias e, var ev)
-- PIB parser: xpath must be absolute on item nodes ('/item/title/text()', '/item/link/text()', '/item/pubDate/text()')
-- MODIS: 400 "No data available" = empty result (task done, not a failure); windows never cross 31 Dec (API max 10 composites)
--        and end 16 days before today; the 52 windows that crossed a year were split into |a and |b tasks
-- market_signals: oil price series labelled as oils (e.g. "coconut oil", not "Copra")
-- feed_health(): mandi fetch counts exclude kind 'ext'; new 'ext_sources_status' list (health check reports them as warnings)
-- ext_coverage(): statement_timeout 60s; index weather_daily(day)
-- fred source: disabled and marked blocked (HTTP 403 from database, workspace and GitHub Actions)
-- geocode Anakapalli retried as 'Anakapalle'

-- 22 Dec 2026 (after the approved cleanup):
-- * drop table private.interstate_raw_old;  (no CASCADE; 2,687,451 archived + verified rows; 1,251 MB -> 612 MB)
-- * drop index public.mandi_prices_crop_idx;  (exact duplicate of mandi_prices_crop_date_idx)
-- * private.ext_put: ON CONFLICT now also updates when only status changes:
--     where (o.value, o.unit, o.status) is distinct from (excluded.value, excluded.unit, excluded.status)
-- * ext_sources 'ap_scr' (AP DES Season and Crop Reports), loaded from archives/production/ap_scr_2023_2025_v2.json;
--   published_at/effective_date set per report year (2025-01-08, 2026-05-05).

-- 22 Dec 2026 (Prompt 4): mandi_weekly aggregated the whole history before the week filter and passed the 3 s anon
-- timeout after the Andhra backfill (LED price board empty). Additive view used by web/src/lib/ticker.ts:
create or replace view public.mandi_weekly_recent with (security_invoker = true) as
select crop, district, regexp_replace(market, '\s+APMC$', '') as market,
       (date_trunc('week', arrival_date::timestamptz))::date as week,
       percentile_cont(0.5) within group (order by modal_price::double precision) as price,
       count(*) as n_reports, max(arrival_date) as last_day
from public.mandi_prices_clean
where crop is not null and modal_price >= 100 and price_unit = 'quintal' and arrival_date >= current_date - 120
group by crop, district, regexp_replace(market, '\s+APMC$', ''), (date_trunc('week', arrival_date::timestamptz))::date;
grant select on public.mandi_weekly_recent to anon, authenticated;
-- 22 Dec 2026 (Prompt 4): ap_scr reloaded from parser v3 (archives/production/scr_v3/scr_<year>.json; raw parse incl.
-- check reasons and page numbers: scr_parsed_raw_2010_2025.tgz). published_at/effective_date: 2023-24 = 2025-01-08,
-- 2024-25 = 2026-05-05, older = crop year start + 24 months (estimated; noted per row). Rows from the earlier parser that
-- v3 did not reproduce: status 'flagged', note 'superseded ...' (kept, not deleted).

-- 22 Dec 2026 (Prompt 4 final round), all applied through the Supabase connection:
-- * migration interstate_archive_cycle: private.interstate_cycle_log, interstate_group_digest, RPCs
--   interstate_cycle_candidates / interstate_group_digest_rpc / interstate_cycle_log_rpc / interstate_delete_archived
--   (refuses: Andhra Pradesh, incomplete groups, no verified archive entry, rows changed) / interstate_restore_check;
--   private.interstate_storage_guard (cron interstate-storage-guard, every 10 min). Thresholds after checking the
--   Supabase docs (Free Plan read-only above 500 MB database size): downloads stop above 480 MB, resume below 450 MB.
-- * migration push_alerts: public.push_subscriptions (RLS own rows), private.push_log (one message per alert per day),
--   push_config / push_due / push_record (service_role only), VAPID keys in private.config; edge function push-alerts
--   (verify_jwt off, own token / session checks); cron push-alerts '17 */2 * * *'.
-- * migration scr_load_queue: private.scr_load_content, private.scr_load_queue, public.scr_queue_year (token-gated,
--   private-bucket URLs only), private.scr_process_queue (cron scr-load-queue), public.scr_queue_status.
--   Loaded 2004-05 .. 2024-25 (21 reports): 105,050 rows for app crops; 4,473 earlier rows flagged "superseded".
-- * MODIS task fix: '|a' split windows had end dates 'AA<yyyyddd>' (51 tasks reset to todo).
-- * migration interstate_daily_archive (owner-approved 22 Dec 2026): interstate_daily_fp / _page / _log / _trim / _restore,
--   private.interstate_daily_archive_log. Years 2001-2024 (767,034 rows) archived to interstate_daily/v1/ (Parquet),
--   verified (count, md5 fingerprint, modal sum, SHA-256 after re-download), training inputs and a full train +
--   inference cycle identical to the database path, then trimmed; restore of 2001 tested (fingerprint match) and
--   trimmed again; VACUUM FULL public.interstate_daily: database 719 MB -> 577 MB.
-- * migration interstate_partial_groups + follow-ups (owner-approved page-by-page cleanup): private.interstate_partial,
--   ingest_interstate_page skips the daily recompute for partial groups, interstate_series and
--   interstate_incomplete_groups leave incomplete groups out of training, interstate_delete_snapshot (refuses AP,
--   in-flight downloads, unverified or changed rows), interstate_daily_upsert (daily summary rebuilt from all pages at
--   completion), interstate_partial_done, interstate_pages_reset (pagination changed -> full re-download),
--   snapshot/finalize candidate RPCs, pg_cron job runner (interstate-jobs) for large groups; group digest ordered
--   COLLATE "C". Reconstruction test: Tamil Nadu amla (5,000 rows, 1 of 14 pages) archived, removed, rebuilt identical.
-- * 22 Dec 2026 evening: all other-state raw rows archived (complete groups + page snapshots), VACUUM FULL
--   private.interstate_raw: database 577 MB -> 393 MB; storage guard resumed downloads.
