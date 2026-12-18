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
| Price alerts, bag-size reports, lot quality, change history | PASS | `test_loggedin.py` 18/18 (mocked session), RLS checked |
| Weekly snapshot of live history | NOT STARTED | plan A1 |
| Model run registry / rollback | NOT STARTED | plan A2 |

## Farmer app
| Item | Status | Evidence / note |
|---|---|---|
| Today: price in any unit, movement, why, sell/store, best mandi, alerts, ask | PASS | `e2e2.py` 41/41, `test_market.py` 21/21, `test_ask.py` 14/14 (live) |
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
