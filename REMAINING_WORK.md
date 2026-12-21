# Remaining work (six consolidated prompts)

Status words as in CLAUDE.md. Detail lives in the named documents; this file stays short.

## Prompt 1: quantity / units and universal forecasting (19 Dec 2026)
- [x] Objective 1, quantity and price units: done in Part 3.5C.1 (34dedf7); regression tests re-run after the ML changes.
- [x] Shared (pooled) model, all crops, horizons 1/3/7/14/30/60/90 days, calibrated 80% ranges (MODELS.md).
- [x] Learner comparison (LightGBM, XGBoost, CatBoost, baselines), cold-start and held-out districts (`data/pooled_comparison.csv`).
- [x] All-India history: `public.interstate_daily` (state pages + sampled days), backfill job `interstate-backfill`.
- [x] Wheat: trained and tested on other-state and all-India prices; outlook passes at every horizon; Eluru journey tested.
- [x] Every crop: quantity, storage inputs, money timing, break-even and what-if sums; tested outlook where one passed.
- [x] Daily retraining with promotion / rollback; prediction log (`private.forecast_log`); eligibility re-checked daily.
- [x] `ALL_CROP_FORECAST_COVERAGE.csv` (per crop: training counts, method, geography, horizons, errors, limitations).
- [ ] Other-state history for the remaining ~115 commodities: queued (460+ state pages); coverage grows with each daily build.
- [ ] Variety- and single-mandi-level outlooks (levels 1 of the hierarchy): not built; too few rows per variety-mandi.
- [ ] Arrivals as a feature: no arrivals in the archive or the live feed.
- [ ] Prediction log vs real prices (accuracy dashboard): log exists; the comparison view is not built.

## Prompt 2: catalogue, sources, transaction network, forecasting improvements (19 Dec 2026)
Coverage (146 crops), before -> after: validated ML 70 -> 70 (Grapes added; Tender Coconut moved to a better
statistical method), validated statistical 0 -> 1, labelled no-change baseline 0 -> 1 (Coconut, Tamil Nadu),
failed validation 16 -> 16, no recent price anywhere 60 -> 58, shadow-only 95. Daily file `COVERAGE_DAILY.json`.
- [x] Commodity review (`public.commodity_review`): 2 aliases, 13 processed/by-products linked to base crops,
      9 unresolved in a review queue that re-raises itself when new rows arrive. Forms table (`public.crop_forms`):
      paddy/rice, raw cashew/kernel, fresh/dry chilli, pods/kernels, seed cotton/lint kept apart.
- [x] BPT: Agmarknet "B P T" is its own key `bpt`; BPT 5204 only when the number is stated.
- [x] Source variety labels (2,153) classified with evidence: `VARIETY_LABEL_CLASSIFICATION.csv`
      (616 mapped, 100 cultivar codes unmapped, 128 product forms, 1,307 trade/local names, 2 generic).
- [x] Price source selection (`web/src/lib/priceSource.ts`): categories never averaged, recency/verification/place
      weighting, robust median with outlier cut, 3 independent sources before private prices count.
- [x] Transaction network: contributors, buyer offers (quantity, quality, validity, delivery, payment), receipts,
      private evidence bucket, admin verification, duplicate/burst/price checks, CSV import, geo confirmation.
- [x] Forecast method choice per crop x geography x horizon (LightGBM, seasonal, 90-day average, smoothing,
      ensembles); no-change baseline shown only as "No forecast" with a tested range; shadow forecasts to 365 days;
      `public.shadow_performance()` compares logged forecasts with actuals.
- [x] Name mismatch found for the missing crops: 63 commodities returned 0 rows because the API spells them
      without the space before "(" (e.g. "Bhindi(Ladies Finger)"); re-queued first, already returning data.
- [x] Partnership enquiry drafts (not sent): `PARTNERSHIP_ENQUIRY_DRAFTS.md`.
- [ ] Missing 58 crops: re-assessed daily as the re-queued pages (144 first) and 1,250 others download.
- [ ] Failed 16 crops: no method beat "no change" with honest ranges; re-tested daily and with Prompt 3/4 features.
- [ ] Market coordinates: 0 of 272 verified, 9 candidates waiting for admin confirmation (none invented).
- [ ] BLOCKED: Telegram, WhatsApp Business, YouTube channels (need accounts/approval); receipt OCR (dependency).
- [ ] Cultivar codes (100) and trade names (1,307): admin mapping review.

Live reconciliation (COVERAGE_DAILY.json, 19 Dec 2026 13:55 IST, after the name fix began recovering data): validated ML 71
(30 own + 41 shared), validated statistical 1, labelled no-change range 1, failed validation 20, no recent price 53
(regional outlooks 35, shadow-only 102). Every crop keeps quantity, storage, break-even and what-if tools.
The 609 official commodities: 156 names map to the 146 app crops (several official names per crop), 13 processed/by-products,
9 in the review queue, 68 out of scope, 363 national-only (never traded in Andhra).
Carried to later prompts: receipt OCR (not built), contributor end-to-end test with a real account, Telegram / WhatsApp /
YouTube (BLOCKED: accounts), market coordinates (0 of 272 verified; 9 candidates for admin).

## Prompt 3: external intelligence (deployed 4f5dba5 + follow-up, 22 Dec 2026)
Detail: LIVE_DATA_COVERAGE.csv (every requested indicator, evidence-based status), DATA_SOURCE_REGISTRY.md.
Registered 20 sources; reachable 14; with stored observations 12; refreshing automatically 11 (database scheduler, every
minute, 1,438 successful runs/day) + 3 via the daily build (World Bank, USDA PSD, holidays).
- [x] Weather: 56 places (13 older districts, 28 current district HQs geocoded incl. Markapuram and Polavaram, 15 competing
      regions); forecast + current hourly; observed history 160,926 rows (2016-, 2022- for current districts).
- [x] Production: APY district area/production AP + Telangana 30,242 rows (1997-~2015); USDA PSD national/world 18,594 rows
      (kept as national features, never shown as district production).
- [x] Trade statistics (Comtrade) 29,155 rows 2016-01..2026-08; policy separate: DGFT notifications / public / trade notices
      503 (2024-), HS codes mapped to crops; PIB running (Hindi feed); GDELT partly rate-limited.
- [x] World Bank prices incl. fertilisers and energy, FAO indices, ECB rates, MODIS NDVI 4,902 rows; holidays 754.
- [x] Features: 139 of 139 defined features carry real values (Paddy, Cotton); 27/27 fixture tests; availability-date rule
      verified on real World Bank and USDA series. Production models unchanged until Prompt 4.
- [x] App: shared weather cache, current-district weather labelled honestly, verified signals card (EN/TE).
- [x] Archive v2: 3,477,144 other-state rows, private bucket (checksums, restore verified), Mac copy.
- [ ] Storage: database 1,085 MB (free plan 500 MB). Proposed cleanup awaits approval (see report). Other-state downloads
      stay paused until then; Andhra history download continues (mandi_prices 325k rows, 168 MB).
- [ ] BLOCKED: FRED (403 everywhere), USDA API (key), India-WRIS (SSL), CBIC (SSL), PPAC (no data file), EIA (403),
      CWC reservoir PDF (parser not built). Recent district production: AP DES PDFs behind a script form (not built).
- [ ] Structured tariff values (trade_policy) need admin entry from DGFT PDFs; arrival quantities: no free source.

## Prompts 4-6
Not started (each begins only when asked).
