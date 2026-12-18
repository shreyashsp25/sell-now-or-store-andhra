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

## Next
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
