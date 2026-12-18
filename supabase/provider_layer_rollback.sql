-- ROLLBACK for Part 3.5B (provider_layer_1/2/3, archive_summary_import, coverage_refresh_status).
-- NOT run automatically. Run only with the owner's approval. Original price rows are never touched:
-- mandi_prices keeps every row; only the columns 3.5B added are dropped (their content is derivable or new).
-- Rows added by the 10-year backfill have provider_id = 'agmarknet_datagov' and source_resource =
-- '35985678-…' with first_seen after 2026-12-18 16:35 UTC; step 4 lists how to remove them if wanted.
begin;

-- 1. schedules
select cron.unschedule(jobname) from cron.job where jobname in ('history-backfill', 'history-gaps', 'agm2-catalogue',
  'coverage-refresh', 'provider-health', 'mandi-current-3', 'mandi-current-4', 'archive-import');

-- 2. restore the 3.5A process_responses (copy of supabase/live_prices.sql + discovery branch, as deployed on 18 Dec 2026)
--    -> re-apply the function body saved in supabase/backup/process_responses_3_5A.sql
\i supabase/backup/process_responses_3_5A.sql
drop function if exists private.queue_history(date, text);
create or replace function private.queue_history(d date)
returns void language plpgsql security definer set search_path = public, private as $$
declare rid bigint; k text := (select value from private.config where key = 'datagov_key');
begin
  select net.http_get(url := 'https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24',
    params := jsonb_build_object('api-key', k, 'format', 'json', 'limit', '5000',
                                 'filters[State]', 'Andhra Pradesh', 'filters[Arrival_Date]', to_char(d, 'DD/MM/YYYY')),
    timeout_milliseconds := 120000) into rid;
  insert into private.fetch_queue values (rid, 'history', d);
end $$;

-- 3. new objects
drop trigger if exists mandi_prices_revise on public.mandi_prices;
drop function if exists private.mandi_prices_revise();
drop view if exists public.ingestion_jobs, public.ingestion_log, public.backfill_progress;
drop function if exists public.crop_quotes(text, int);
drop function if exists private.history_step(int), private.history_gaps(), private.mark_day_failed(text, date, int),
  private.queue_agm2_catalogue(), private.ingest_agm2_catalogue(jsonb), private.ingest_agm2_commodities(jsonb, text),
  private.provider_health_refresh(), private.ingest_archive_summary(jsonb), private.queue_archive_import(text),
  private.refresh_status();
drop table if exists private.history_days, private.source_records, private.import_log;
drop table if exists public.price_revisions, public.source_markets, public.source_commodities, public.source_varieties,
  public.source_grades, public.price_providers, public.price_history_summary;
alter table public.mandi_prices drop column if exists provider_id, drop column if exists source_resource,
  drop column if exists revision, drop column if exists first_seen, drop column if exists first_seen_basis,
  drop column if exists price_category, drop column if exists validation;
alter table private.fetch_log drop column if exists provider_id, drop column if exists received, drop column if exists valid,
  drop column if exists inserted, drop column if exists updated, drop column if exists rejected,
  drop column if exists duplicates, drop column if exists response_ms;
-- review queue: back to the 3.5A kinds (first resolve or delete rows of the 4 new kinds)
update public.master_review set status = 'ignored'
 where kind in ('catalogue_market_missing', 'variety_match', 'market_location', 'suspicious_price');
alter table public.master_review drop constraint if exists master_review_kind_check;
alter table public.master_review add constraint master_review_kind_check check (kind = any (array['market_name', 'district_name',
  'market_district_conflict', 'commodity_name', 'market_unplaced', 'committee_unplaced']))
  not valid;   -- not valid: rows of the new kinds (status ignored) stay readable

-- 4. derived tables from the snapshot taken before the coverage refresh (private.bak_20261218_*)
delete from public.variety_coverage where true;   insert into public.variety_coverage select * from private.bak_20261218_variety_coverage;
delete from public.recovery_state where true;     insert into public.recovery_state select * from private.bak_20261218_recovery_state;
delete from public.variety_archive where true;    insert into public.variety_archive select * from private.bak_20261218_variety_archive;
-- optional (only if the owner wants the backfilled history removed too):
-- delete from public.mandi_prices where arrival_date < date '2026-04-21';
commit;
