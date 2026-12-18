# Testing report

Latest verified results. Commands and status words as in `CLAUDE.md`. Replace this file's tables after every phase;
keep older runs only as one line in "History".

## Run of 18 Dec 2026 (measurement system phase)

| Check | Command / place | Result | Status |
|---|---|---|---|
| Unit tests | `cd web && npx vitest run` | 60 / 60 (was 46; `units.test.ts` 31: the 14 required cases + owner's examples ₹3,000/q = ₹30/kg = ₹1,500/50 kg = ₹2,250/75 kg = ₹2,400/80 kg = ₹30,000/t, every package type, every preset round trip, bunch/bundle/lot/litre never kg, gross−tare−cut, original vs per kg, working lines, % move identical in every unit, unit-change rule, rule precedence/expiry/unverified) | PASS |
| Type check / build | `npx tsc --noEmit -p .`, `npm run build` | no errors; built | PASS |
| Lint | — | no linter configured | NOT APPLICABLE |
| Browser tests, local build | `tests/run_baseline.sh http://localhost:4173/` | 19 of 20 files pass: e2e2 41/41, guest 25/25, storage 16/16, variety 18/18, picker 10/10, **units 38/38**, market 21/21, board 15/15, ask 14/14, unitsize 8/8, translit pass, short 13/13, jump 5/5, loggedin 18/18, names 8/8, help 4/4, wxlive 13/13, varpicker 15/15, layout 0 issues | PASS |
| `test_catalogue.py` on the local build | same | 11/12: local `index.json` has 45 crops (the 146-crop data is built by CI) | FAIL (environment: the local data is older than the CI-built data; re-run on the live site) |
| SQL = TypeScript | `unit_shift_guess` on 10 ratios | same answers as `unitShiftGuess` tests | PASS |
| Database | Supabase SQL | `unit_rules` 4 (all with source + link); `unit_anomalies` 13 (8 unit changes kept out, 5 outliers kept in); `mandi_prices` 47,472 → `mandi_prices_clean` 47,464; `mandi_weekly` 8,317 rows | PASS |
| RLS | `set local role anon` | reads 4 verified rules and the 8 exclusion rows only; insert into `unit_rules` refused; update of `unit_anomalies` refused | PASS |
| Health check | `pipeline/health_check.py` | new warning lists the 8 open flags; feed OK | PASS |
| Scheduled job `unit-shift-check` | 19:50 IST daily | not yet run on its own (full history run by hand) | NOT TESTED |
| Admin → Units tab | — | type-checks and builds; not browser-tested | NOT TESTED |

**Test changes (why they were not weakened):** the unit chips became one button + sheet, so `test_units.py`,
`test_unitsize.py`, `test_market.py` and `test_short.py` now choose units through `tests/e2e/unitpick.py`; every earlier
check is kept (the "Calculated from" line is now checked in "How is this worked out?") and 14 checks were added.
`audit.js` now skips content inside a closed `<details>` (Chrome lays it out although it is not shown); its `<summary>`
is still checked. `layout.py` and `e2e2.py` read/wrote files outside the repository; now they use the repository's
`audit.js` and a temporary screenshot folder.

## Run of 18 Dec 2026 (variety coverage phase, commit 3804ad1)

| Check | Command / place | Result | Status |
|---|---|---|---|
| Unit tests | `cd web && npx vitest run` | 46 / 46 (7 files: units incl. the 14 required conversion cases, forecasts = Python, storage, varieties incl. price kinds + favourites/recent, market, ask, transliteration) | PASS |
| Type check | `npx tsc --noEmit -p .` | no errors | PASS |
| Build | `npm run build` | built | PASS |
| Lint | — | no linter configured | NOT APPLICABLE |
| Pipeline export | `build_models.py` (CI and local) | phone trees = scikit-learn, largest difference 0.00e+00; 146 crops written | PASS |
| CI | GitHub Actions run 50271325301 | retrain ✓, unit tests + build ✓, Pages deploy ✓; Android/Windows still building at report time | PASS (apps NOT TESTED at report time) |
| CI run before the fix | run 50269428781 | data check failed: a district offered without a price series (new crops with old prices only) → fixed in commit 3804ad1 | FAIL → fixed |
| Browser tests, local build with new data | `tests/run_baseline.sh http://localhost:4173/` | all files pass after two test updates (see below); layout audit 0 issues | PASS |
| Browser tests on the live site after deploy | `test_catalogue.py` 12/12, `test_varpicker.py` 15/15, `test_variety.py` 18/18, `e2e2.py` 41/41 | all pass | PASS |
| Database | Supabase SQL | `catalogue_commodities` 146, `crop_varieties` 742, `variety_archive` 6,000 / 9,003, `variety_archive_weeks` 0, `district_map` 0, `variety_coverage` 0; latest price day 18 Dec 2026; fetch errors 24 h: 0 | PARTIAL (data load blocked, KNOWN_ISSUES #1) |
| RLS | `set local role anon` | anon cannot insert `unit_reports`, `lot_quality`, `price_alerts`; reads only public tables | PASS |
| SQL functions | `variety_key('Paddy','BPT-5204')` = bpt5204, `('Paddy','Other')` = unnamed, `('Groundnut','TMV-2')` = tmv-2 | as expected | PASS |
| Scheduled jobs | `catalogue-discover` 19:45 IST, `coverage-recover` 20:15 IST | not yet run | NOT TESTED |
| Secret scan | grep of every committed package | no keys, tokens or the temporary loader token | PASS |

**Test changes made in this phase (why they were not weakened):**
- `e2e2.py`: searching "జీడి" now finds two crops (Cashew and the new Cashew Kernel); the check now expects both and still
  requires Cashew.
- `test_variety.py`: the variety list moved from a Today card to the Variety ▼ selector; the same checks (prices differ,
  sorted, search, mandi list, price follows the variety, Telugu keeps it, no overlap) now run on the Prices card and the
  selector. 18 checks, was 20 (the two dropped checked the removed Today card layout).
- `audit.js`: when a bottom sheet is open, only the sheet is checked (the page behind is covered by design).
- New: `test_varpicker.py` (variety selector, price kinds; `variety_status` mocked), `test_catalogue.py` (146 crops, last prices).

## Baseline before this phase (18 Dec 2026, live, commit 4bfc826)
Unit 44/44 · tsc pass · browser 248/248 checks in 17 files · layout audit 0 issues.

## What is not covered by automated tests
- Admin Coverage tab (no browser test yet), scheduled discovery/recovery jobs (first run pending), Android/iOS/desktop
  shells (built by CI, not exercised), performance (not measured), real phone hardware (manual).

## History
- 17 Dec 2026: batches 1–5 (moves, alerts, best mandi, ask, charts, short forecasts, quality, admin): all browser files pass live.
