-- Prompt 1 (19 Dec 2026): data for the shared forecasting model and its prediction log. Applied as migrations
-- interstate_weekly_prices, interstate_state_pages, forecast_prediction_log, fix_mark_day_failed_ambiguous.
-- Function bodies as deployed: select pg_get_functiondef('private.<name>'::regproc) for
--   queue_interstate(text,date), ingest_interstate(jsonb,text,date), queue_interstate_page(text,text,int),
--   ingest_interstate_page(jsonb,text), interstate_step(int), queue_forecast_log(), ingest_forecast_log(jsonb),
--   mark_day_failed(text,date,int) (fixed: parameter "status" clashed with a column), history_step(int)
--   (counts only its own requests). private.process_responses() has branches 'interstate', 'interstate_page',
--   'forecast_log'.
-- Rollback (does not touch mandi_prices or any user data):
--   select cron.unschedule('interstate-backfill'); select cron.unschedule('forecast-log');
--   drop table public.interstate_daily, private.interstate_queue, private.interstate_pages, private.interstate_raw,
--   private.forecast_log; (and remove the three branches from process_responses)

-- per-state daily medians of all-India Agmarknet rows (public read: open government data, aggregated)
create table if not exists public.interstate_daily (
  commodity text not null, state text not null, day date not null,
  markets int not null, records int not null,
  modal_median numeric not null, modal_p25 numeric, modal_p75 numeric, min_median numeric, max_median numeric,
  fetched_at timestamptz not null default now(),
  primary key (commodity, state, day));
alter table public.interstate_daily enable row level security;
create policy "interstate read" on public.interstate_daily for select to anon, authenticated using (true);
grant select on public.interstate_daily to anon, authenticated;

-- work lists: sampled Wednesdays (one request per commodity and day, all states) and whole-state pages (5,000 rows)
create table if not exists private.interstate_queue (
  commodity text not null, day date not null, status text not null default 'todo' check (status in ('todo', 'queued', 'done', 'failed')),
  priority int not null default 5, tries int not null default 0, rows int, updated_at timestamptz default now(),
  primary key (commodity, day));
create table if not exists private.interstate_pages (
  commodity text not null, state text not null, page_offset int not null, status text not null default 'todo',
  tries int not null default 0, total int, rows int, priority int not null default 1, updated_at timestamptz default now(),
  primary key (commodity, state, page_offset));
create table if not exists private.interstate_raw (
  commodity text not null, state text not null, market text not null, day date not null,
  modal numeric not null, min_price numeric, max_price numeric, primary key (commodity, state, market, day));

-- every published shared-model forecast, copied daily from the app's predictions.json
create table if not exists private.forecast_log (
  version text not null, made timestamptz not null, crop text not null, geo text not null, level int not null,
  base_date date not null, base_price numeric not null, h int not null, lo numeric not null, mid numeric not null, hi numeric not null,
  ok boolean not null, logged_at timestamptz not null default now(), primary key (version, crop, geo, h));

select cron.schedule('interstate-backfill', '* * * * *', $$select private.interstate_step(10)$$);
select cron.schedule('forecast-log', '40 17 * * *', $$select private.queue_forecast_log()$$);   -- 23:10 IST
-- seeds: Wheat state pages (Telangana, Karnataka, Tamil Nadu, Odisha, Chhattisgarh, Kerala, priority 1); page 0 for
-- every "prices" crop x (Telangana, Karnataka, Tamil Nadu, Odisha); Wednesdays 2014-today for 20 commodities.
