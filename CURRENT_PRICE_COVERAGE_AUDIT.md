# Current price coverage audit (Part 3.5C, items A–G)

Measured on the live database 19 Dec 2026, 00:00–00:05 IST, unless a different time is given.

## A. Old history kept out of decisions — PASS
- Change: `web/src/components/PriceFinder.tsx`. When the best quote found is older than 365 days (`isStale`), the finder
  now says **"Price currently unavailable"** and folds the old quote inside a closed "See the last price on record"
  section with its full date (e.g. 2011). Stale quotes are also left out of "Compare other mandis".
- Where old prices can reach: only `PriceFinder` calls `price_discovery` (grep of `web/src`, 19 Dec). Revenue, alerts
  (`cropQuotes(crop, 16)`), rankings, best mandi and sell/hold read `crop_quotes` / `mandi_prices` with day windows, and
  the model pipeline reads only rows from `2026-04-21` (`LIVE_FROM`). The 2003–2019 archive (`variety_archive`,
  `archive_summary.json`) is read by no farmer screen other than the finder.
- Tests: vitest `PriceFinder.test.ts` (2 new tests; 95/95 total). Browser `test_finder.py` adds the "Alur Sanna" case
  (newest quote 17 May 2011): no price card, "Price currently unavailable", details closed, opens to the 2011 quote,
  0 overlaps. Local run: 18/18 PASS.

## B. Backfill — PARTIAL (running)
`private.history_days`: 627 of 3,411 days done, 0 failed, oldest finished day 20 Aug 2024. `mandi_prices` 78,316 rows,
20 Aug 2024 – 18 Dec 2026. Rate measured between 23:41 and 23:59 IST: about 6 days a minute, so the remaining ~2,780 days
need roughly 8 hours (expected finish about 08:00 IST 19 Dec, if the rate holds).

## C. Storage and backups — PARTIAL
- Database 94 MB; `mandi_prices` 44 MB; `private.source_records` 280 kB.
- What exists: rollback SQL files (`supabase/provider_layer_rollback.sql`, `supabase/backup/process_responses_3_5A.sql`)
  and four in-database snapshot tables (`private.bak_20261218_*`). These are **not full backups**: they live in the same
  database and cover only the tables they copied.
- Full backups: Supabase's daily backups depend on the plan; the plan and backup list are not readable through the
  connection used here — **BLOCKED** (owner can check Dashboard → Database → Backups).

## D. Scheduled jobs — PARTIAL
25 cron jobs (24 + new `private-chilliyard`). 14 have run; 0 failures in the last 24 hours. Not yet run (their first
scheduled time has not come): mandi-current-3, mandi-current-4, archive-import, master-import, master-import-process,
history-gaps, commodity-catalogue, report-retention, variety-candidates, agm2-catalogue, private-chilliyard (its parser
was run by hand: 15 rows, fetch_log 949).

## E. Market locations — PARTIAL
272 markets; 0 have confirmed coordinates. The geo job ran 76 times and produced 7 candidate locations
(`market_locations`, all "approximate_market_area", status candidate) under the strict town-match rule. Candidates need
admin confirmation before use. No coordinates were invented.

## F. Variety labels — PARTIAL
- Every variety name seen in the last 30 days (144 crop–variety pairs) resolves to a key; 0 are unresolved ("raw:").
- `variety_aliases`: 849 verified, 4 candidates.
- `discovered_names` (mostly from history and the archive): 225 new, 12 mapped, 1 added. These are historical names
  awaiting review, not missing live prices.

## G. Catalogue integration — PARTIAL
- Commodities (Agmarknet 2.0 catalogue, 609): 154 in the app (144 crops), 24 Andhra candidates, 68 out of scope,
  363 national only.
- Varieties (2,153 in `source_varieties`): stored as a catalogue; a variety is shown to farmers only when it has a price
  row. Mapping all 2,153 is not done.

## H. Private sources
See PRIVATE_SOURCE_PILOT_RESULTS.md: 20 private observations, admin-only, 0 used in farmer numbers.
