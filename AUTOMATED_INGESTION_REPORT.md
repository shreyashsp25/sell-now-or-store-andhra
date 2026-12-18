# Automated ingestion report (Part 3.5B)

**Where the jobs run:** pg_cron inside the Supabase project (Postgres 17, region ap-south-1). The web requests go out through pg_net. Nothing depends on a browser, a farmer, a button or the owner's laptop. The GitHub Actions build (daily 20:30 IST and on every push) publishes the history summary that the database imports itself.

**Time zone:** cron schedules are in UTC (IST = UTC + 5:30).

**Evidence:** `cron.job_run_details`, read at 23:04 IST on 18 Dec 2026, plus `private.fetch_log` (every request, with received / valid / inserted / updated / rejected / duplicate counts since 3.5B). The admin sees the same in Admin → "Price sources & jobs".

## 1. Jobs (real run history, last 7 days)

| Job | Schedule (UTC) | Does | Runs (7 days) | Failed | Last run | Status |
|---|---|---|---|---|---|---|
| mandi-current-1 | 07:30 | Today's Andhra prices (13:00 IST) | 3 | 0 | 18 Dec 07:30 | **PASS** (automatic) |
| mandi-current-2 | 13:30 | Same (19:00 IST) | 3 | 0 | 18 Dec 13:30 | **PASS** |
| mandi-current-3 | 04:30 | Same (10:00 IST), new in 3.5B | 0 | 0 | — | NOT VERIFIED (first run 19 Dec 10:00 IST) |
| mandi-current-4 | 06:00 and 10:00 | Same (11:30 and 15:30 IST), new | 0 | 0 | — | NOT VERIFIED |
| mandi-recent | 01:30 | Re-fetch the last 3 days (late and revised reports) | 3 | 0 | 18 Dec 01:30 | PASS |
| mandi-backfill | every 2 min | Recent days queue | 2,126 | 0 | running | PASS |
| mandi-process | every minute | Stores responses (validation, revisions, counts) | 4,253 | 0 | running | PASS |
| history-backfill | every minute | 10-year backfill, up to 6 days a run | 57 | 0 | running | PASS (automatic since 16:38 UTC) |
| history-gaps | Sun 21:50 | Re-queue thin or empty weekdays | 0 | — | — | NOT VERIFIED (weekly) |
| coverage-refresh | hourly :50 | Rebuild variety coverage + status (also after each feed batch) | 1 | 0 | 18 Dec 16:50 | PASS (1 automatic run) |
| coverage-recover | 14:45 | Recovery queue (aliases, discovery, neighbouring states) | 1 | 0 | 18 Dec 14:45 | PASS |
| catalogue-discover | 14:15 | All-India feed → new names + neighbouring-state references | 1 | 0 | 18 Dec 14:15 | PASS |
| variety-candidates | 14:55 | Fuzzy variety matches → review | 0 | — | — | NOT VERIFIED (first run 19 Dec 20:25 IST); run by hand once (4 candidates) |
| agm2-catalogue | Sun 22:05 | Agmarknet 2.0 catalogue | 0 | — | — | NOT VERIFIED (weekly); run by hand twice (4,179 markets) |
| commodity-catalogue | Sun 22:25 | Compare 609 official commodities with the app | 0 | — | — | NOT VERIFIED (weekly); run by hand once |
| archive-import | Mon 16:30 | Pull archive_summary.json from Pages, check the count | 0 | — | — | NOT VERIFIED (weekly); queued by hand once: 12,045 / 12,045 stored |
| master-sync / master-unplaced | 14:35 / 14:40 | Master data (3.5A) | 1 / 1 | 0 | 18 Dec | PASS |
| master-import(-process) | Mon 16:10 / 16:20 | Master data import (3.5A) | 0 | — | — | NOT VERIFIED (weekly; first Monday after 3.5A) |
| unit-shift-check | 14:20 | Unit anomaly flags | 1 | 0 | 18 Dec 14:20 | PASS |
| provider-health | every 30 min | Provider health from the log | 2 | 0 | 18 Dec 17:30 | PASS |
| geo-candidates | every minute | One OSM search per market | 21 | 0 | running | PASS |
| report-retention | 20:15 | Anonymise farmer reports past retention | 0 | — | — | NOT VERIFIED (daily, first run 19 Dec 01:45 IST) |

**Totals:** 24 jobs configured and deployed. 14 have run automatically with no failure. 10 have not reached their first scheduled time yet and are **NOT VERIFIED**.

## 2. Why "every 15–60 minutes" is not used for prices

The data.gov.in table is a daily table that fills during the day. Five checks a day (10:00, 11:30, 13:00, 15:30 and 19:00 IST), plus the 07:00 re-fetch of the last 3 days, catch late and revised reports.

The processing step no longer rewrites rows that did not change. A changed price is kept in `price_revisions` (0 revisions so far).

More frequent requests would only repeat unchanged rows.

## 3. Failure handling (tested on 18 Dec)

| Case | Behaviour | Evidence |
|---|---|---|
| HTML instead of JSON | Logged as "unexpected non-JSON response"; the day is re-queued | Code path in `process_responses` v2 |
| Schema change (no `records`, no `data.market_data`) | Logged as "schema change …"; nothing stored | Caught in a real run: the first catalogue run failed on a missing `cmdt_id` and was logged; fixed and re-run |
| HTTP 429 | Day re-queued after 30 minutes | `mark_day_failed` (no 429 seen yet) |
| Lost request (no response in 15 minutes) | Logged "no response" and re-queued with a growing wait (10 min × tries, 8 tries) | `history_days.next_try` |
| Interrupted job / restart | State lives in tables (`history_days`, `fetch_queue`); the next run continues | Resumable by design; not forced in a test |
| Rows outside the valid range (no date / market / commodity, modal ≤ 0, date in the future) | Rejected and counted | `fetch_log.rejected` |
| min > modal or modal > max | Stored with validation = `min_modal_max_order` | Column `mandi_prices.validation` |
| Overlapping coverage refresh | Second caller skips (advisory lock); the hourly run reconciles | `refresh_status()` |
| The coverage refresh fails | Transaction rolls back: the previous coverage stays | Single-transaction design |

## 4. Backfill progress (18 Dec 2026, 23:03 IST)

| Item | Value |
|---|---|
| Days to fetch | 3,411 (2016-12-18 … 2026-04-20; newest first) |
| Done | 267 days; 13,003 rows stored; oldest done 2025-07-28 |
| Failed / given up | 0 / 0 |
| Throughput | About 5 days a minute (6 queued per run; the shared queue is capped at 8 so the daily feed is never blocked) |
| Estimated finish | About 10–11 hours: 19 Dec 2026, around 09:30–10:30 IST, if the rate holds |
| Storage | mandi_prices is 39 MB for 60,522 rows. The archive has about 270,000 rows for this period, so expect about +175 MB; the database will grow to about 260 MB (86 MB now) |
| Cost | No new charges: data.gov.in is free; Supabase usage stays inside the current project. The plan's storage limit was not readable through the connection, so the owner should check that ~260 MB fits the plan. |
