-- 1) Prices told by farmers and approved by an admin, as weekly medians per mandi (no names, no user ids).
--    The daily model build adds them to the government feed, so farmers' reports fill missing mandis and weeks.
create or replace function public.farmer_reports_weekly(since date)
returns table (crop text, district text, market text, week date, price double precision, n_reports bigint, last_day date)
language sql stable security definer set search_path = public as $$
  select r.crop, r.district, r.market, date_trunc('week', r.report_date)::date,
         percentile_cont(0.5) within group (order by r.price_rs_q)::double precision, count(*), max(r.report_date)
  from public.price_reports r
  where r.status = 'approved' and r.report_date >= since
  group by 1, 2, 3, 4;
$$;
revoke all on function public.farmer_reports_weekly(date) from public;
grant execute on function public.farmer_reports_weekly(date) to anon, authenticated;

-- 2) Health of the price feed, for the daily check (GitHub Actions) and the admin page. Numbers only.
create or replace function public.feed_health()
returns json language sql stable security definer set search_path = public, private as $$
  select json_build_object(
    'checked_at', now(),
    'latest_price_day', (select max(arrival_date) from public.mandi_prices),
    'prices_last_3_days', (select count(*) from public.mandi_prices where arrival_date >= current_date - 3),
    'prices_last_14_days', (select count(*) from public.mandi_prices where arrival_date >= current_date - 14),
    'last_fetch', (select max(at) from private.fetch_log),
    'last_current_fetch', (select max(at) from private.fetch_log where kind = 'current'),
    'fetches_24h', (select count(*) from private.fetch_log where at > now() - interval '24 hours'),
    'fetch_errors_24h', (select count(*) from private.fetch_log where at > now() - interval '24 hours' and (status is distinct from 200 or error is not null)),
    'untagged_commodities_14d', (select coalesce(json_agg(distinct commodity), '[]'::json) from public.mandi_prices
                                 where crop is null and arrival_date >= current_date - 14),
    'cron_jobs_active', (select count(*) from cron.job where active),
    'queued_requests', (select count(*) from net.http_request_queue)
  );
$$;
revoke all on function public.feed_health() from public;
grant execute on function public.feed_health() to anon, authenticated;

-- 3) remove the one-off probe table used to check the 2018-2025 history (it confirmed the gap is in the source data)
drop table if exists private.probe;

select public.feed_health() as health;

-- 23 Dec 2026: feed_health counts Andhra feed fetches (fetches_24h / fetch_errors_24h) apart from other-state page
-- downloads (interstate_fetches_24h / interstate_errors_24h); applied as migration feed_health_separate_interstate.
