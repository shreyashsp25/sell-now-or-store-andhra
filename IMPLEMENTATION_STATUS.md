# Implementation status

Status words as in `CLAUDE.md` §4. Updated **18 Dec 2026**. Evidence: `TESTING_REPORT.md` (tests), `ML_VALIDATION_REPORT.md` (models).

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
