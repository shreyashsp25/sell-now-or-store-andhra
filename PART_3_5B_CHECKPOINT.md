# Part 3.5B checkpoint

Updated 18 Dec 2026, 21:45 IST. Resume from "Next" without repeating "Done".

## Done
- **3.5B.1 Baseline verified against the live database (all match 3.5A):**
  - 28 districts, 688 mandals, 272 markets (231 yards, 2 sub-yards, 39 Rythu Bazars), 258 placed, 189 committees.
  - 146 commodities, 742 active varieties (323 unresolved), 15 open review items.
  - 47,519 price rows, latest 18 Dec 2026; 59 commodities and 224 markets in 2026.
  - 0 coordinates, addresses or e-NAM flags.
- **Scheduled jobs (pg_cron history, 7 days):**
  - All succeeded; none failed.
  - mandi-process ran 4,162 times and mandi-backfill 2,081 times.
  - master-sync, master-unplaced, unit-shift-check, catalogue-discover and coverage-recover each ran automatically once, on 18 Dec (14:15–14:45 UTC).
  - master-import (weekly, Mondays) has not run yet.
- **Audit findings (evidence in the session):**
  1. **data.gov.in history is thin before 22 Jul 2026.** It covers about 20–60 Andhra markets a day before that date, against about 210–220 from 22 Jul 2026. Re-querying old days on 18 Dec gave the same counts (2016-06-15: 452, 2019-06-14: 59, 2022-06-15: 52, 2024-06-14: 48), equal to the archive. This is a **provider limitation**, not a pipeline one.
  2. **variety_archive is only partly loaded.** It has 6,000 rows, against 12,045 (commodity, variety, grade, district, market) groups in the archive, and no Rice rows. So 93 Rice entries show "not found" although the archive has their prices. This is an **implementation gap**.
  3. **refresh_coverage is not scheduled,** so variety_coverage and recovery_state are stale. For example, BPT 5204 is listed as "nearby state price" although it was reported today.
  4. **Market.tsx (alerts) truncates:** `.limit(3000)` is capped at 1,000 rows by the server, and the rows are unordered.
  5. **varieties.ts truncates:** `.range(0, 9999)` is capped at 1,000 rows.
  6. **Admin lists truncate:** profiles (limit 5000), app_events (3000), generic tables (2000) and variety_coverage_summary (2000) are all capped at 1,000.
  7. **pipeline/master_data.py** pages the whole mandi_prices table. It works, but will grow with the backfill.
  8. **The upsert overwrites revised prices** with no history, and rewrites unchanged rows (fetched_at churn).
  9. **The `distinct on` key without district** collapses records only when the same quote is published under both the old and the new district name. Checked on 1,740 Andhra records: 15 collapsed, all identical prices. So no genuine loss.
  10. **The all-India feed pages completely:** 17,228 records in 4 pages, and the extra pages come back empty.
  11. **Agmarknet 2.0 public catalogue** (`api.agmarknet.gov.in/v1/daily-price-arrival/filters`, no key):
      - 609 commodities, 2,154 varieties, 18 grades, 37 states, 751 districts, 4,180 markets.
      - It lists 226 Andhra markets under the 28 current districts; 222 match the directory by exact feed name.
      - The other 4 differ only by a double space or are the two Rompicherlas.
      - The **price report endpoints need a CAPTCHA**, so they are not used.
  12. **Other sources checked:**
      - **e-NAM:** the dashboard's data requests (`Ajax_ctrl/trade_data_list`) return HTTP 500 to non-browser clients.
      - **market.ap.nic.in:** DNS fails.
      - **Rythu Bazar site** (183.82.5.184): times out.
      - **UPAg data API:** needs an OAuth login.
      - **CEDA Agmarknet API:** needs an e-mail OTP key; non-commercial use only.
      - **Telangana, Tamil Nadu and Odisha portals:** DNS fails from Supabase.
      - **Karnataka KRAMA:** reachable (HTML).
  13. **BPT 5204 = Samba Mahsuri:** ANGRAU, released 1986; merging the two is verified.
      - **Sona Mahsuri = BPT 3291:** a different cultivar (ANGRAU, 1982), so it must not be merged with BPT 5204.
- **Reverted earlier at the user's request:** the first 3.5B probes (783 sample rows, 10 log rows, a probe table).
- **Written, not yet applied:** `supabase/provider_layer.sql`.
  - It adds the provider registry, revisions, raw records, the 10-year backfill, the Agmarknet 2.0 catalogue adapter, process_responses v2, `crop_quotes()`, the job and log views, and the schedules.
  - The first apply attempt waited for a confirmation question from the Supabase connection, which got no answer, so **nothing was applied.**

## Done (after the owner's go-ahead, 22:04 IST)
- **Migrations applied:**
  - `provider_layer_1_registry_revisions_raw` (16:35 UTC)
  - `provider_layer_2_backfill_catalogue_functions` (16:36 UTC)
  - `provider_layer_3_first_seen_basis_catalogue_fix`
  - `archive_summary_import`
- **Safeguards checked:**
  - **Review queue:** the new rule keeps all 6 old kinds and adds 4.
  - **Timestamps:** first_seen_basis = 'inferred_from_fetched_at' on the 47,519 rows that existed before the migration; new rows are 'recorded'.
  - **Access:** the private schema is not reachable by anon or authenticated users. Every new public table has row-level security (catalogue tables: read-only; price_revisions: admin only). The ingestion views are admin only.
  - **Data kept:** no price row was deleted or changed (only new columns were added).
- **Provider registry:** 25 providers seeded (agmarknet_datagov is the only operational price source).
- **Agmarknet 2.0 catalogue ingested:** 4,179 markets (220 in Andhra, all matched to the directory, 0 district conflicts), 609 commodities, 2,153 varieties, 17 grades.
- **10-year backfill running** (history-backfill every minute): 12 days done at 22:20 IST; mandi_prices at 48,048 rows.
- **Archive summary:**
  - `pipeline/history_export.py` writes 12,045 rows (all 1,858,510 archive observations; 596 Rice rows covering 105 Rice variety names).
  - `ingest_archive_summary()` and `queue_archive_import()` are in place, with an archive-import cron (Mon 22:00 IST).
  - **Not run yet:** this needs the build (CI) to publish `archive_summary.json` on Pages.
- **Waiting for the owner's approval in the Supabase confirmation:** the `private.refresh_status()` function (hourly coverage refresh plus recovery status) and its cron.

## Done (23:20 IST)
- **Safety:**
  - Rollback SQL written (`supabase/provider_layer_rollback.sql` + `supabase/backup/process_responses_3_5A.sql`).
  - Snapshots of the derived tables: private.bak_20261218_{variety_coverage 6,273; recovery_state 742; variety_archive 6,000; crop_varieties 742}.
  - The Supabase plan / automatic backups could not be read through the connection (get_project shows no backup data). **Not verified.**
- **Coverage refresh:**
  - `private.refresh_status()`: advisory lock (no overlap), one transaction (readers never see an empty table; an error keeps the old rows); execute revoked from API roles.
  - Runs after each daily-feed batch with new or changed rows (event-driven), plus hourly at :50.
  - BPT 5204 → current (reported 2026-12-18).
- **Pagination:**
  - `crop_quotes()` serves the app (one snapshot, no 1,000-row cap).
  - `fetchAll()` is used for the variety list, alerts (via crop_quotes) and every Admin list.
  - `master_data.py` reads only rows ≥ 2026-04-21.
  - 11 new unit tests (0 / 1 / 999 / 1,000 / 1,001 / 2,500 / 10,001 rows, insert during paging, max, errors).
- **Price discovery:** `public.price_discovery()` covers levels A–I. Tested: BPT 5204 Visakhapatnam → A ₹6,000 today; Sona Masuri Guntur → D (Karnataka Chintamani) + F (Tiruvuru 29 Oct); Basmati-370 → I (will become F after the archive import).
- **UI:**
  - The PriceFinder card replaces the old tier line.
  - Varieties with no price at all are folded away (search still finds them).
  - "Notify me" for a variety is stored on the phone (varWatch) and checked when Today opens.
- **Variety identity:**
  - variety_aliases has 849 rows: exact + verified synonyms (BPT 5204 = Samba Mahsuri; Sona Masoori spellings; BPT 3291).
  - pg_trgm candidates go to review (4 so far). Admin approval triggers reprocessing.
  - 218 of 323 unresolved labels classified by explicit rules (needs_review = true); 105 remain, with evidence.
- **Contributions:** price_reports extended (grade, quantity, weights, commission, deductions, transport, net, source type, consent, receipt path/status, duplicate, suspicious, retention). Duplicate and plausibility trigger; public aggregate needs ≥ 3 reporters; retention job; setting contributions_v2 = off.
- **e-NAM:** 33 markets true (Lok Sabha Q.1229, 30 Jul 2024, complete list); 200 yards false (as of that date); 39 Rythu Bazars unknown (not applicable).
- **Locations:** market_locations candidates from OSM Nominatim (one a minute; only results whose own town matches the market; never shown until an admin verifies).
- **Admin:** "Price sources & jobs" tab (providers, jobs with real run history, backfill, failures, retry).
- **Backfill:** history_step raised to 6 a minute.
- **Pushed:** commit 7abe993 (CI running at 23:20).

## Done (00:00 IST, 19 Dec)
- **CI run 50346173183 (7abe993):** all 6 jobs succeeded; Pages deployed.
- **Archive summary loaded into the database by the import job** (import_log: expected 12,045, stored 12,045, ok):
  - price_history_summary 12,045 rows = 1,858,510 observations, 204 commodities; Rice 596 rows / 105 variety names.
  - variety_archive 6,000 → 9,003; variety_coverage 6,273 → 8,898 rows; varieties with any history 621 → 864.
- **Recovery status:**
  - Before (snapshot): 608 not found, 134 nearby state.
  - After: 120 current, 1 stale, 89 nearby state, 536 last price only, 21 not found.
- **Rice (103 entries):** 1 today (BPT 5204), 5 live but older than 30 days, 97 historical only (last seen 2003–2019), 10 with a neighbouring-state price. `reports/rice_catalogue_entries.csv` has all 103.
- **Bug fixed:** Agmarknet's "Jaggery" (271 rows since Mar 2026) was not mapped to the Jaggery crop (crop_names gained 'jaggery'; the 271 rows got their crop; no price changed).
- **e-NAM, locations and contributions:** done (see above).
- **Backfill:** 213 of 3,411 days done; mandi_prices 57,565 rows, oldest 2025-09-20.
- **Waiting for the owner's approval in Supabase:** the migration `commodity_catalogue_review` (new table commodity_catalogue + private.refresh_commodity_catalogue() + weekly cron) compares the 609 Agmarknet 2.0 commodities with the app's 146 crops and Andhra observations.

## Done (23:20 IST)
- **Commodity comparison:** commodity_catalogue covers all 609 official commodities (154 in the app / 24 Andhra candidates / 68 out of scope / 363 never seen in Andhra). Weekly cron.
- **price_discovery fixed:** it failed from the app (DELETE without WHERE) and took 8.1 s → 0.33 s. refresh_coverage now calls variety_key once per spelling (2.1 s).
- **Reports written:**
  - DATA_PROVIDER_BENCHMARK.md
  - AGRICULTURAL_PRICE_COVERAGE_REPORT.md
  - VARIETY_PRICE_RECOVERY_REPORT.md
  - MARKET_GEOGRAPHICAL_ENRICHMENT_REPORT.md
  - AUTOMATED_INGESTION_REPORT.md
  - 4 CSV matrices in reports/
- **Docs updated:**
  - IMPLEMENTATION_STATUS
  - KNOWN_ISSUES (#25–31)
  - DEVELOPMENT_PLAN §14
  - DATA_SOURCE_REGISTRY (9g–9i, rule 9)
  - AGRICULTURAL_MASTER_DATA_AUDIT §10
  - ML_VALIDATION_REPORT §6
  - TESTING_REPORT
- **Tests:**
  - vitest 93/93
  - local baseline all pass except catalogue 11/12 (local data only)
  - new: test_providers 17/17, test_finder 12/12
- **Next:** push (2nd commit), live baseline and layout, check the backfill in the morning.

## Done (23:45 IST): phase closed apart from the running backfill
- **Pushed:** 9fb7195 (CI push run 50353267263 succeeded).
- **Live baseline** (tests/run_baseline.sh on the Pages URL): **ALL PASSED**, including catalogue 12/12, providers 17/17, finder 12/12, layout 0 issues.
- **Backfill at 23:41 IST:** 501 / 3,411 days, 26,980 rows, oldest 2024-12-06, 0 failures; mandi_prices 74,499. At about 5.4 days a minute it should finish around 19 Dec 08:30–09:00 IST.
- **coverage-refresh** ran automatically again at 17:50 UTC.

## Remaining (not started / blocked)
- **Owner:** check Supabase backups and the storage limit (KNOWN_ISSUES #27).
- **Admin:** review the 218 rule-classified labels, the 5 variety_match items and the location candidates.
- **Blocked:** Agmarknet 2.0 reports (token), CEDA (registration), e-NAM (SFAC agreement), AP Marketing Dept (site down).
- **Not built:** receipt upload / OCR.
- **After 21 Dec:** confirm that the weekly and new jobs ran (AUTOMATED_INGESTION_REPORT §1).

## Next (superseded; kept for the record)
1. Apply `provider_layer.sql` (after the owner answers the Supabase confirmation).
2. Seed the providers and run the catalogue once.
3. Start the backfill.
4. Archive summary import: build in CI → Pages JSON → pg_net import (`ingest_archive_summary`).
5. `price_discovery()` RPC (levels A–I).
6. Variety identity tables and the review queue; classify the 323 unresolved labels.
7. Frontend:
   - `crop_quotes()` in live.ts and Market.tsx;
   - paging in varieties.ts and Admin;
   - VarietyPicker without the empty list;
   - a discovery card;
   - i18n.
8. Admin: providers, jobs, backfill progress.
9. Contributions schema (behind a flag).
10. Reports (5) and CSV matrices; doc updates; tests; push; live check.
