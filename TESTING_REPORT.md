# Testing report

Latest verified results. Commands and status words as in `CLAUDE.md`. Replace this file's tables after every phase;
keep older runs only as one line in "History".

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
