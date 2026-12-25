# Implementation status

Status words as in `CLAUDE.md` §4. Updated **25 Dec 2026** (owner's follow-up fixes; five-user review in `USER_REVIEW_FIXES.md`). Evidence: `TESTING_REPORT.md` (tests), `ML_VALIDATION_REPORT.md` (models).

## Data and backend
| Item | Status | Evidence / note |
|---|---|---|
| Agmarknet prices twice daily + late-report catch-up | PASS | latest observation 18 Dec 2026; 0 fetch errors in 24 h (`feed_health()`) |
| Daily retrain, tiering, exact export, deploy | PASS | Actions run 50271325301: retrain, tests, Pages all success |
| Health check (daily, GitHub issue on failure) | PASS | running since Dec 2026 |
| Catalogue: 146 commodities (13 categories, Telugu, botanical names, raw/processed, units) | PASS | `catalogue_commodities` = 146 rows; live `index.json` = 146 crops |
| No crop dropped for lack of recent data | PASS | live index: 99 crops with `no_recent`, each with dated last prices; `test_catalogue.py` 12/12 live |
| Variety catalogue: 147 curated + 595 mandi-reported | PASS | `crop_varieties` = 742 rows |
| 43 official APSSDCL varieties | BLOCKED | `supabase/catalogue_official.sql` prepared; loading needs owner's go-ahead |
| Variety archive (2001–2026) | PARTIAL | 6,000 of 9,003 rows loaded; rest in `supabase/catalogue_rest.sql` (blocked as above) |
| Variety history week counts / forecast eligibility | BLOCKED | `variety_archive_weeks` = 0 rows (same file) |
| District name map for coverage | BLOCKED | `district_map` = 0 rows (same file) |
| Coverage matrix (`variety_coverage`, summary view) | NOT TESTED | tables and refresh function exist; first refresh scheduled 20:15 IST 18 Dec 2026; 0 rows now |
| Daily recovery job (`recover_gaps`) | NOT TESTED | scheduled 20:15 IST; first run pending |
| Daily discovery job (all-India names + neighbour-state prices) | NOT TESTED | scheduled 19:45 IST; first run pending |
| Offline use (phone keeps the crop data) | PASS | fixed 18 Dec: offline reload shows the price (`test_units_verify.py`) |
| Price alerts, bag-size reports, lot quality, change history | PASS | `test_loggedin.py` 18/18 (mocked session), RLS checked |
| Measurement engine (weight / package / count / own / volume units, presets 20–100 kg, custom, gross−tare−cut, original vs per kg) | PASS (count and litre: engine only, no crop uses them yet) | `units.test.ts` 31/31 incl. the owner's ₹3,000/q examples; `test_units.py` 38/38 (local build) |
| Trading-unit rules with source, place and dates (`unit_rules`, `unit_rule_for`) | PARTIAL (crop stage stored but not used in look-up; only 4 sourced rules) | 4 sourced tomato rules; SQL `unit_rule_for('Tomato','crate',null,'Madanapalli APMC')` = 25; anon reads verified only, cannot insert |
| Original unit kept on every quote; clean prices (`price_unit`, `mandi_prices_clean`, `mandi_weekly`) | PASS | 47,472 raw → 47,464 clean rows; per-kg of a ₹3,000/q quote = 30; weekly view 113 ms as anon |
| Reporting-unit change monitor (daily 19:50 IST) + Admin → Units review | PARTIAL | job command run by hand (13 flags; re-run adds 0); SQL = TS at the edges; Admin → Units browser-tested with a mocked admin (`test_units_verify.py`); the scheduled run itself NOT TESTED yet |
| Master geography: 28 districts (LGD), 688 mandals with pre-2022 district, lineage view | PASS | LGD files in `data/master/`; `geo.test.ts` 8/8; database rows after import: TESTING_REPORT |
| Market directory: 272 markets (258 placed), 189 committees (188 placed), 457 source names, market × commodity history | PARTIAL | built from Agmarknet names + department AMC list; official yard list (324) not reachable; 14 markets in review |
| Variety classification (cultivar / class / grade / form / brand / size / local / unresolved) | PASS | `variety_kinds` applied: 742 rows classified, 323 unresolved flagged |
| Master data loaded in the database (import from the published file) | PASS | 28 / 688 / 189 / 272 / 457 / 3,785 rows; every live row tied to a market |
| Daily master sync (new names, district conflicts, unplaced) + weekly import | PARTIAL | functions run by hand (15 items queued); scheduled runs not yet observed |
| Model input placed by market → LGD mandal → pre-2022 district (Polavaram/Annamayya mapping fixed) | PARTIAL | code changed; effect measured at the next retrain (ML_VALIDATION_REPORT) |
| Weekly snapshot of live history | NOT STARTED | plan A1 |
| Model run registry / rollback | NOT STARTED | plan A2 |

## Part 3.5B: providers, history, discovery (18 Dec 2026)

**Provider registry**
- **Status:** PASS.
- **Evidence:** `price_providers` lists 25 sources, readable by anon; Admin → Price sources & jobs.

**Agmarknet 2.0 catalogue adapter**
- **Status:** PASS (manual runs); the weekly schedule is NOT VERIFIED yet.
- **Evidence:** 4,179 markets, 609 commodities, 2,153 varieties, 17 grades; 220/220 Andhra markets matched.

**10-year backfill**
- **Status:** PARTIAL (running).
- **Evidence:** 267 of 3,411 days done, 13,003 rows, 0 failures; finishes about 19 Dec morning.

**Archive summary**
- **Status:** PASS.
- **Evidence:** 12,045/12,045 rows (import_log). Rice 596 rows, 105 names.

**Raw records + price revisions**
- **Status:** PASS (built). Revisions: 0 seen so far.
- **Evidence:** `private.source_records`; `price_revisions` (admin only).

**Coverage refresh (after each feed + hourly)**
- **Status:** PASS.
- **Evidence:** advisory lock, one transaction; ran automatically at 16:50 UTC; BPT 5204 shows as current.

**1,000-row limit**
- **Status:** PASS.
- **Evidence:** `crop_quotes()` = exact count (3,143 Paddy rows); `fetchAll()` in alerts, variety list and Admin; 11 unit tests.

**price_discovery() levels A–I**
- **Status:** PASS.
- **Evidence:** test_providers 17/17; test_finder 12/12 (live data); 0.33 s for Paddy.

**Variety identity (aliases, review)**
- **Status:** PASS (verified merges); PARTIAL (105 labels unresolved).
- **Evidence:** 849 aliases; 218 of 323 labels classified with needs_review.

**e-NAM membership**
- **Status:** PASS.
- **Evidence:** 33 yes / 200 no (Lok Sabha Q.1229, 30 Jul 2024).

**Market coordinates and addresses**
- **Status:** BLOCKED / PARTIAL.
- **Evidence:** 0 verified; OSM candidates for admin review (2 so far); no official address list reachable.

**Transaction contributions**
- **Status:** PARTIAL (database only, setting off).
- **Evidence:** fields, duplicate and suspicious checks, aggregate with ≥ 3 reporters, retention job.
- **Not built:** receipt upload UI, storage bucket, OCR.

**Farmer screen: price finder, folded unpriced varieties, variety "notify me"**
- **Status:** PASS.
- **Evidence:** test_varpicker 17/17, test_finder 12/12, Telugu, 360 px, 0 overlaps.

**Other price providers (e-NAM, AP Marketing Dept, UPAg, CEDA, Agmarknet 2.0 reports)**
- **Status:** BLOCKED.
- **Evidence:** DATA_PROVIDER_BENCHMARK.md §3.
## Prompt 1: forecasting for every crop (19 Dec 2026)

**Shared (pooled) model**
- **Status:** PASS.
- **Evidence:** `pipeline/pooled.py` (LightGBM, q10/50/90, 7 horizons 1 to 90 days, conformal 80% ranges), trained here on 983,681 origins; beats "no change" at every horizon on 2023+ test rows (MODELS.md). Daily in CI with promotion/rollback; predictions logged to `private.forecast_log`.

**All-India history**
- **Status:** PARTIAL (running).
- **Evidence:** `public.interstate_daily` (Wheat complete for 5 southern/eastern states daily + sampled all-India days); 460+ more state pages queued for the other crops.

**Every crop gets decision tools**
- **Status:** PASS.
- **Evidence:** quantity, storage, money timing, outlook (tested horizons only, geography named) and break-even / what-if on all 146 crops; `test_outlook.py`. ALL_CROP_FORECAST_COVERAGE.csv.



**Quantity in the farmer's own unit**
- **Status:** PASS.
- **Evidence:** `QtyPicker` + `lib/quantity.ts` (grams / pieces / ml canonical, exact paise). Independent of the price unit; per-crop memory; bags/crates with weight presets and custom weight; gross/tare, mixed bag weights, loose crop behind a fold. vitest 12 new tests (all 20 required cases); browser `test_quantity.py` 30/30.

**Every total uses the same weight**
- **Status:** PASS.
- **Evidence:** advice sentence, scale picture, three-ways table, money bill, best mandi, nearby mandi, saved advice (`quantity_entry` column), records, calculator, question box. 15 hardcoded quintal assumptions listed in MEASUREMENT_SYSTEM_AUDIT.md §3.

**Screenshot issues**
- **Status:** PASS.
- **Evidence:** price lines all in one unit with the unit named, "all varieties" note; weather follows the farmer's district (Eluru for every crop); price heading from the quote's date; places listed apart under details.



**Private source research**
- **Status:** PASS (research), PARTIAL (access).
- **Evidence:** PRIVATE_AGRICULTURAL_SOURCE_DIRECTORY.md, PRIVATE_SOURCE_FEASIBILITY_REPORT.md. 37 provider rows: 7 automated, 8 accessible, 15 discovered, 7 blocked; 0 private sources permitted.

**Private observation store**
- **Status:** PASS.
- **Evidence:** `market_observations_private` (18 price categories, evidence, source date, original unit); admin-only RLS (anon: permission denied). 20 rows: ChilliYard 15, news 4, IndiaMART 1, all unverified.

**ChilliYard connector**
- **Status:** PASS (internal only; not shown to farmers).
- **Evidence:** cron `private-chilliyard` 12:15 IST; fetch_log 949: HTTP 200, 15 of 15 cards; re-run adds 0 duplicates; parser fails loudly on layout change.

**Old history kept out of the answer**
- **Status:** PASS.
- **Evidence:** PriceFinder shows "Price currently unavailable" for quotes older than 365 days; vitest 95/95; test_finder.py 18/18 locally.

**Reports:** REAL_WORLD_PRICE_COMPARISON_REPORT.md, PRIVATE_SOURCE_PILOT_RESULTS.md, DATA_PROVIDER_ACCESS_PLAN.md, CURRENT_PRICE_COVERAGE_AUDIT.md.

## Farmer app
| Item | Status | Evidence / note |
|---|---|---|
| Today: price in any unit, movement, why, sell/store, best mandi, alerts, ask | PASS | `e2e2.py` 41/41, `test_market.py` 21/21, `test_ask.py` 14/14 (live) |
| Unit selector Crop / Variety / "80 kg bag ▼ ₹…", remembered per crop, "How is this worked out?" | PASS | `test_units.py` 38/38, `test_unitsize.py` 8/8, `test_market.py` 21/21, `test_short.py` 13/13 (local build); live re-test after deploy |
| District ▼ (all 28 for every crop) and Mandi ▼ (directory, crop-reporting first, search all AP, favourites); district kept when the crop changes | PASS | `test_master.py` 46/46 on the live site; `geo.test.ts` 28 × 146 crops |
| No local price: nearby prices / last price here / notify when available | PASS | `test_master.py` |
| All live rows reach the phone (paged past the 1,000-row API limit) | PASS | Paddy 3,138 of 3,138 rows |
| Variety selector (search, favourites, recent, "I don't know") | PASS | `test_varpicker.py` 15/15 live (variety_status mocked in the test) |
| Price kinds labelled (exact / other Andhra / last / other state / general / none) | PARTIAL | UI verified with mocked data; the live data for "last" and "other state" arrives after the first coverage refresh and full archive load |
| Last reported prices for crops with no recent report | PASS | `test_catalogue.py` 12/12 live |
| Prices tab: variety comparison, charts, district board | PASS | `test_variety.py` 18/18, `test_board.py` 15/15 |
| Short forecasts 1/2/4 weeks with SHAP | PASS | `test_short.py` 13/13; ML report |
| Telugu / English everywhere | PASS | every browser test runs both; reported varieties show English names (KNOWN_ISSUES) |
| Admin: coverage tab + CSV, discoveries | PARTIAL | builds and type-checks; not browser-tested; shows empty until the first refresh |

## External / not possible yet
| Item | Status | Blocker |
|---|---|---|
| Arrival quantities | BLOCKED | not in the data.gov.in feeds; Agmarknet 2.0 access needed |
| Push notifications while app closed | BLOCKED | Firebase account in the owner's name |
| Free-form AI chat | BLOCKED | paid AI service key |
| Photo quality grading | BLOCKED | no labelled data |
| IMD warnings | BLOCKED | IMD API needs a whitelisted fixed IP |

**Next phase can proceed:** yes for independent work (plan A1–A4, B); the catalogue completion waits for the owner's go-ahead on loading the two SQL files.

## Prompt 2 (19 Dec 2026)
| Item | Status |
|---|---|
| Commodity review queue, processed/by-product links, crop forms, BPT key | PASS (DB checks, vitest) |
| Variety label classification (2,153) | PASS (rule-based, evidence per row; mapping of unmapped names is admin work) |
| Price source selection library | PASS (vitest 6) |
| Contributors, buyer offers, receipts, evidence bucket, admin network tab | PARTIAL (RLS verified as anon / non-admin; UI built, no e2e with a real signed-in contributor) |
| Method selection, baseline outlook, shadow forecasts, daily coverage report | PASS (pipeline run, CSV/JSON written) |
| Market coordinates | PARTIAL (9 candidates, 0 confirmed) |
| Telegram / WhatsApp / YouTube connectors, OCR | BLOCKED |


## Five-user review (24 Dec 2026)
| Item | Status | Evidence / note |
|---|---|---|
| 79 issues from five users | 70 PASS · 6 PARTIAL · 2 BLOCKED (+ the paid half of 76) | `USER_REVIEW_FIXES.md`, `TESTING_REPORT.md` (run of 24 Dec 2026) |
| Advice waits for amount and money timing; low offers flagged; break-even price shown | PASS | e2e2, test_guest, test_storage, test_ask |
| Prices older than a year hidden; every date with its year | PASS | test_catalogue |
| Mandi map points (214 of 272) and Telugu mandi names (257 of 272) | PARTIAL | `data/master/market_places.csv`; Known issues 25, 26 |
| Alerts per mandi (app and phone notifications) | PASS | migrations p7_alert_market, p7_alert_market_names; edge function push-alerts v3 |
| FPO member phone and village, edit, CSV import | PASS | migration p7_fpo_member_details; test_roles |
| Buyer marketplace; WhatsApp/SMS; SMS number check | BLOCKED | Known issues 27, 28 |

## Owner's follow-up (25 Dec 2026)
| Item | Status | Evidence / note |
|---|---|---|
| No price carried to another crop or place (Today, Mill, Trader, Buyer, FPO) | PASS | `test_switch.py` 20/20 |
| Time choices and other low-contrast text | PASS | `layout.py` + `contrast.js`: 0 issues |
| Advice sentence matches its scale | PASS | `test_advice_agree.py` 76/76 |
| Below MSP: "Ask about MSP first" (Home and the assistant) | PASS | `test_advice_agree.py`, `test_ask.py` |
| Mandi points (223 of 272), district centres (28 of 28), build-time distance check | PASS | `geo.test.ts`, `check_places()` |
| FPO member form without an account | PASS | `test_roles.py` 69/69 |

## Second re-test (25 Dec 2026, afternoon)
| Item | Status | Evidence / note |
|---|---|---|
| FPO shared costs split by weight; counted costs ask "how many" | PASS | `test_retest3.py`, `commerce.test.ts` |
| MSP whatever the advice; exact comparison; high and per-kg offers | PASS | `test_retest3.py`, `forecast.test.ts` |
| Odd prices never best or 🏆; nearest mandi ≤ 100 km; newest report per mandi | PASS | `test_retest3.py`, `market.test.ts` |
| District alerts (app and phone notifications) | PASS | migration p8_alert_district; `test_retest3.py` |
| Ask: value, outlook, variety, own-district weather; current district names | PASS | `ask.test.ts`, `test_retest3.py` |
| Mandi points 253 of 272; all mandi names in Telugu | PARTIAL | 19 mandis without a point; 120 hand-written Telugu names to be checked |
| SMS/WhatsApp alerts, SMS number checks | BLOCKED | paid services |
