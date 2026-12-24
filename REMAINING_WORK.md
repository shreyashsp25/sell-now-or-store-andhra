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
- [x] Storage (22 Dec): the old interstate table (2,687,451 archived, row-hash verified rows, 301 groups) was dropped
      without CASCADE after the archive was verified. Database 1,251 MB -> 612 MB (about 959 MB of the 2 GB free disk
      including WAL). 52 groups (789,693 rows) stay live. Duplicate index mandi_prices_crop_idx removed (same as
      mandi_prices_crop_date_idx). Archive + pipeline/archive_restore.py preserved. Other-state backfill stays paused.
- [ ] Storage still above the 500 MB fair-use quota: next candidates (need approval): mandi_prices_market_idx (12 MB,
      6 scans), scratch tables (private.interstate_raw_restore_test, archive_hash_v2, db_hash_v2, cleanup_scope_*), an
      archive-verify workflow for the remaining 52 groups. Avoid large sorts/EXCEPT (temp spill filled the disk once).
- [x] AP Season and Crop Reports (DES) 2023-24 + 2024-25: 12,715 unique values loaded (15,479 parsed lines; 2,764 repeats),
      8,563 pass checks (district columns add up to the state total; single-crop yield pages; no conflicting duplicates),
      4,152 flagged and not used. Real publication dates kept (8 Jan 2025, 5 May 2026), 26 current districts (LGD), t and kg/ha.
- [x] Season-specific features scr_prod/yield_{kharif,rabi,total}{,_yoy,_dev5} + scr_age: inference-eligible for ~20 crops;
      not training-eligible yet (2 report years). APY ap_* features marked stale (source ends 2015-16), never inference-eligible.
- [ ] Prompt 4 input: parse older reports 2004-05..2022-23 (13-district layout, needs district mapping) for training history;
      Table V B out-turn pages (cotton, groundnut, chillies, turmeric: pp. 269-273 of 2024-25) and Table IX (groundnut AP vs
      India 1959-60..2024-25); Table VII B farm harvest prices. Revision feature waits for a re-published year.
- [ ] BLOCKED: FRED (403 everywhere), USDA API (key), India-WRIS (SSL), CBIC (SSL), PPAC (no data file), EIA (403),
      CWC reservoir PDF (stale since May 2025), IOCL fuel page (redirect loop).
- [ ] Structured tariff values (trade_policy) need admin entry from DGFT PDFs; arrival quantities: no free source.


## Prompt 4 checkpoint (22 Dec 2026; milestones 4.1-4.4, 4.7-4.8, part of 4.13-4.14 done)
- [x] 4.1 baseline: production = pooled LightGBM (prices only) + per-crop models (MODELS.md). Ablation rows 673,848.
- [x] 4.2 weather: not failing (hourly, last success 21:27 UTC, 56 places incl. all 28 districts). The "20:26" reading
      was taken before the next hourly run. News supply/policy features were constant because no verified supply/policy
      event exists (only DGFT trade notices): those columns are no longer created; unverified/rejected events excluded.
- [x] 4.3/4.4 AP Season and Crop Reports: parser v3 (pipeline/scr_parse.py): area tables, yield checked as production
      x 1000 / area (never summed), Cane/Gur and Kapas/Lint split, bale units, two tables per page, rows by district
      name (13 / 23 undivided / 26). 13 crop years parsed: 2010-11, 2011-12, 2012-13, 2014-15, 2015-16, 2017-18 ..
      2024-25 (139,605 values, 115,463 valid; reasons per year in SCR_VALIDATION_AUDIT.csv). Loaded for app crops:
      79,591 rows (database), all rows in the private bucket (production/scr_v3/). Undivided reports: Telangana
      districts as TG:, state row as AP_UNITED (never "AP"). Earlier-parser rows kept, flagged "superseded".
- [ ] OCR needed (no digits in the text layer): 2004-05 .. 2009-10, 2013-14, 2016-17. 2011-12 / 2012-13 partly read.
- [x] 4.7/4.8 ablation A-H (MODELS.md): no group improves the shared model meaningfully; calendar and weather help
      some crops at 90 days (Tomato +9-12%), trade and economy overfit. Production model unchanged (prices only).
- [x] 4.13 best mandi: ranked by net proceeds (vehicle trips, return trip, commission, market fee, loading), distance
      labelled as an estimate; 4.14 breakEvenPrice() (money formula, selling costs counted once). Tests pass.
- [x] Routing (selection 2021-22 + validation 2023, test 2024+): 106 cells / 49 crops in pipeline/routing.json, live in
      pooled.py (candidate lgbm_<group>, shown only if it passes the rule). Crop-report features never routed (dates).
- [x] Mandi / variety evaluation: 31 crops with a validated mandi cell, 26 with a validated variety cell (not yet in the app).
- [x] Streaming interstate: pipeline/interstate_stream.py (pyarrow, resumable CHECKPOINT): 3,477,144 archive rows ->
      market_day (16.8 MB) + state_day (2.5 MB, 733,846 rows) in the private bucket interstate_raw/agg/. Database untouched.
- [x] Prices-only crops: the farmer can type an offer; totals say which price they use ("at Rs X per quintal").
- [x] Tests: test_journeys.py A-L 58/58; weather tests use a controlled Open-Meteo reply (real provider: --real and
      health_check.py).
- [ ] Interstate downloads stay paused: resuming needs a staging cycle (download -> archive -> aggregate -> remove the
      staged raw rows), and removing rows needs the owner's approval. OCR of 8 old reports. Background push alerts
      (web push needs VAPID keys + service-worker push handler; in-app and open-app notifications work). Show
      validated mandi / variety forecasts in the app.


## Prompt 4 final round (22 Dec 2026) - done / open
- [x] Crop reports 2004-05 .. 2024-25 loaded (105,050 rows for app crops; 85,508 valid, 19,542 flagged with reasons).
- [x] Production / yield / area features tested with conservative dates; routed in 15 cells (MODELS.md).
- [x] Mandi / variety forecasts live (EN/TE): 153 series, 35 crops (33 mandi-level, 19 variety-level).
- [x] Push alerts deployed (server side tested). Real phone delivery: owner to test. Android APK (Capacitor) has no Web
      Push: OUTSTANDING (needs Firebase Cloud Messaging).
- [x] Storage (Supabase Free Plan: database read-only above 500 MB; storage 1 GB; egress 5 GB uncached + 5 GB cached):
      database 719 MB -> 393 MB. interstate_daily 2001-2024 (767,034 rows) in private Parquet (verified, restore
      tested, identical training inputs and train + forecast run); other-state raw rows: complete groups archived and
      removed, incomplete groups archived page by page (81 partial groups, reconstruction tested on Tamil Nadu amla),
      0 raw rows left; VACUUM FULL. Private storage 137 MB. Downloads resumed automatically by the guard at 393 MB.
- [x] Incomplete other-state groups are left out of training (owner rule). Production after this (8da3a3d): 72
      validated ML crops (42 shared + 30 own) vs 78 before the exclusion; coverage returns as groups complete.
- [x] NDVI recovered (777 tasks done, 236 new rows on 22 Dec).
- [ ] Partial groups: their daily summaries are rebuilt from all pages when the last page arrives (finalize_group);
      first completions still to be observed.
- [ ] Health check counted 125 data.gov.in interstate page timeouts (22 Dec morning) as feed failures; the mandi feed
      is fine. Watch it now that downloads have resumed.
- [ ] Egress is not visible from SQL: check Dashboard > Usage monthly (daily CI reads ~10 MB of archive files).
- [ ] Blocked / rate-limited: GDELT (429), CWC, IOCL/PPAC fuel, FRED, USDA API, India-WRIS.

## Prompt 5: roles, farmer-first screen, commercial calculators, assistant (22 Dec 2026)
Done (PASS, tested): first launch = language, then role (farmer default; guests need no login); five roles with
4-tab navigation, multi-role accounts, switching under Me, returning users open their workspace; role never grants admin
(protect_profile checked with a non-admin account). Farmer screen: one main flow; weather, mandis, MSP, storage cost,
ticker and charts under "More"; storage options and "My selling expenses" collapsed; gross vs money in hand with unknown
costs never zero; coconut by count; compact searchable crop chooser (146 crops). Shared engine `lib/commerce.ts`
(expense bases, transport trips, mass balance, break-even, sensitivity, trade margin, delivered cost, FPO allocation in
paise). Mill / trader / buyer / FPO workspace `pages/Business.tsx`. Assistant: buy / break-even / money-for-bags intents,
Romanised Telugu, "I understood" line. Tables saved_calcs, fpo_orgs/members/records (`supabase/prompt5_roles.sql`);
FPO privacy verified with two accounts (no read/write/update/delete across FPOs; member sees own records only).
Open: FPO member invitation by phone (managers add members by account id only through the database today); saved
calculations have no list screen yet (stored privately); Android APK push still needs FCM; Prompt 6 full regression.

## Prompt 6 farmer corrections (23 Dec 2026)
Done (PASS): no default quantity anywhere (was 50 q); remembered quantity labelled; district never chosen from crop or
price availability (fresh guest gets an inline district chooser); only a local quote at most 7 days old is used as the
farmer's price (nearby/old/state/model prices only as labelled references; otherwise the buyer-offer field is shown);
crop chooser is a bottom sheet (3 favourites, recent, 6 common, search, voice search, all 146); forecasts show one summary
(may rise / may fall / little change / not enough evidence, with period, rupees, range and geography) and details behind
"View detailed forecast"; "How it works", install hint (moved to Me) and sign-up cards removed from Today; one Listen
button; price unit beside the price; shortcuts to nearby mandis and price alert; money in hand by who transports
(buyer collects / I deliver / not decided) with one deduction and one delivery field, detailed costs behind "advanced".
Measured at 360x800 (Eluru, Paddy): page 3,493 -> 2,035 px; price 1,799 -> 672 px (first screen); advice 2,383 -> 1,029
px; open crop list 12,604 -> 1,961 px (sheet). Fresh guest: one screen (800 px).
Open: primary flow is about 1.8 screens (target 1-1.5); mandi names are not translated to Telugu (no verified source);
"common crops" is Andhra-wide, not per district.

## Prompt 6 final (23 Dec 2026)
Done: app-only pushes publish with the current production models (release asset "model-data", replaced only by a
successful retrain), retraining on pipeline/data changes and daily; cleanup workflow single-instance; FPO invitations
(manager invites a mobile; only that account accepts within 14 days), member removal / leaving, last manager protected;
Saved calculations screen (open, rename, copy, delete; guests on the phone, signed-in in the account, copy-to-account);
district "most traded" crops in the crop chooser (master data report counts, last 2 years); assistant: weather, storage
cost, follow-up questions, "which crop?" choices; alert kinds (target / sudden) and message language per phone;
update notice inside installed apps; health check separates other-state page timeouts from the Andhra feed; storage
guard pause 465 MB / resume 440 MB (checked every minute) + daily VACUUM FULL of private.interstate_raw.
Open (genuine blockers): Android push needs a Firebase project and google-services.json (not available); in-browser
receipt OCR not added (would add a large download on rural phones; manual entry with admin verification stays);
no verified Telugu names for mandis; nearby-market / new-variety / weather / policy messages are in-app only (background
push covers target price and sudden change); database base size ~428 MB leaves little room on the 500 MB free plan.

## Prompt 6 business-role corrections (23 Dec 2026, committed locally, not pushed)
Done (PASS, local tests): no default quantity for any role; role wording ("How much raw material will you purchase?",
"How much are you trading?", "How much do you want to buy?"); FPO quantity only from member contributions (the 0 kg /
10 quintal contradiction is gone); Prices tab never picks a district for a fresh guest; mandi table shows the 3 most
relevant (buyers: cheapest fresh) with search and "show all"; shortlists search all mandis (no 8/4 limits).
Tabs: Farmer Home/Prices/Alerts/Me; Mill Mill/Markets/Stock/Me; Trader Trade/Markets/Stock/Me; Buyer Buy/Markets/Alerts/Me;
FPO Home/Members/Sales/Me; Ask is a microphone button in the top bar (never covers content).
Mill: profit, margin, money needed and break-even first; "My mill setup" (template, recovery %, losses, costs, kept on
the phone) and sensitivity folded. Trader: automatic best price differences across all fresh mandis (gross, costs
flagged), remembered buy price/costs/routes. Stock screen (shared lib/stock.ts) for mill raw/finished and trader
purchase/sale history. FPO: contributions in kg/quintal/tonne/bag/sack, sale lots by variety and grade, add members by
mobile (manager-only RPC), member names for managers only, paid/unpaid, CSV and print statement. Assistant suggestions per
role using the current crop and quantity.
Measured at 360x800 (fresh guest): buyer 2,598 -> 1,984 px; FPO 3,197 -> 1,730 px; trader 2,846 -> 2,691 px; mill
4,010 -> 4,079 px on first use (setup open once), 2,362 px returning with profit/break-even at 618 px.
Open: stock is kept on the phone only (no account sync); member invitations need the member to have an account first;
FPO paid status for guests is local. Farmer items kept for final verification: primary flow 1.8 -> 1-1.5 screens;
district-specific common crops from verified market data; verified Telugu mandi names.

## Prompts 4-6
Not started (each begins only when asked).

### Prompt 6 final regression (24 Dec 2026)
- Fixed from the regression: crops with no active Andhra district series (e.g. Coconut) showed an endless spinner on Today
  (now the prices-only screen, plus an outlook from another state when one passed its test); month boxes overflowed their
  card on 360 px phones; "ఎండు మిర్చి" (dry chillies) price questions were answered as weather ("ఎండ" = sun).
- Old e2e suites updated for the Prompt 5 onboarding through tests/e2e/seed.py (role chosen this visit, own district,
  "More" opened). Where live data changed (e.g. no paddy price in Kurnool/Guntur this week), suites use a district that has one.
- Data, not code: test_outlook_kinds Coconut baseline (no Coconut outlook passed its test in the current build);
  test_units_verify one check hit Open-Meteo 429 from the test machine (the app's 429 message is tested in test_wxlive).
- Live fix (24 Dec, after app-v3.65): when the build cannot fetch the weekly weather forecast (Open-Meteo), index.json has
  `week: null` for every district and Today crashed ("Cannot read properties of null (reading 't')"). The weather strip now
  hides the weekly line and the assistant says there is no weather data. Follow-up: the pipeline could keep the last good
  weekly forecast with its date instead of null.
- Assistant (24 Dec, from live use): answers are said again in the new language when the farmer switches language after
  asking; misheard district names from speech are matched by sound ("srika column" → Srikakulam, one-letter tolerance on a
  consonant skeleton, Latin text only); no price in the asked district → the latest Andhra price elsewhere, marked
  "not your district, use only to compare". Mic recognition language follows the app language when 🎤 is pressed; on
  browsers without Telugu speech (e.g. some Safari versions) speech comes back in English letters.


## Five-user review (24 Dec 2026)
79 issues; status per issue in `USER_REVIEW_FIXES.md`. Open items:
- [ ] Telugu reader to check 107 hand-written mandi names; 13 landmark Rythu Bazars stay English (Known issue 25).
- [ ] Map points for the last 58 mandis (Known issue 26).
- [ ] Buyer-seller marketplace: owner's decision (Known issue 27).
- [ ] WhatsApp / SMS alerts and SMS number checks: paid services, not planned at ₹0 (Known issue 28).
- [ ] Variety photos: no photos we are allowed to use.
- [ ] 595 mandi variety names without Telugu (Known issue 3).
