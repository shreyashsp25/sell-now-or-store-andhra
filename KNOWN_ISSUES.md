# Known issues

Open items only; move fixed ones to the bottom with the date. Updated **18 Dec 2026**.

| # | Issue | Impact | Status | Next step |
|---|---|---|---|---|
| 1 | Catalogue data only partly in the database: `variety_archive` 6,000 / 9,003 rows; `variety_archive_weeks`, `district_map` empty; 43 official varieties not loaded | Coverage matrix incomplete; forecast eligibility shows "history counts not loaded yet"; "last price" missing for some varieties | BLOCKED | Owner's go-ahead to apply `supabase/catalogue_rest.sql` and `supabase/catalogue_official.sql` (a temporary SQL loader was stopped by a safety check and removed) |
| 2 | Coverage, recovery and discovery jobs have not run yet | Admin Coverage tab empty; variety "last price / other state" labels have no live data until then | NOT TESTED | Check after 20:15 IST 18 Dec 2026: row counts in `variety_coverage`, `recovery_state`, `discovered_names`, `reference_prices`; `private.fetch_log` kinds `discover`, `recover` |
| 3 | 595 mandi-reported varieties have no Telugu name (English shown in Telugu mode) | Telugu readers see codes/English names | Open | Admin → Varieties, or a reviewed list |
| 4 | Live price history since Apr 2026 exists only in Supabase | Loss if the project is deleted | Open | Plan A1: weekly snapshot |
| 5 | No model version registry, drift monitoring or automatic rollback | Regressions only visible in logs | Open | Plan A2 |
| 6 | Browser tests are not run in CI | Regressions caught only when run by hand | Open | Plan A4 |
| 7 | No linter configured | Only type checking is automatic | Open | Add ESLint only if the owner wants it |
| 8 | Paddy MSP quality limits use the KMS 2020-21 to 2024-25 specification; other crops have none | Limits may be out of date | Open | Read the KMS 2026-27 notification; add other MSP crops |
| 9 | Admin Coverage tab not browser-tested | — | NOT TESTED | Add a mocked-session test once data exists |
| 10 | GitHub Actions warns that Node 20 actions are deprecated | Future CI breakage | Open | Update action versions when v5 actions are available |
| 11 | Local `npx vitest run` with freshly built data fails the "phone forecast = Python" check unless the build also writes the fixtures | Developer confusion only | Documented | Always build with `--fixtures web/src/lib/__fixtures__/forecasts.json` |
| 12 | Desktop project copy needs delete permission per session for `git pull` | Copy can lag behind | Documented | Re-request permission when pull fails |
| 13 | 671 live records still have no crop (fish, wood, ghee, prawn, "other pulses") | None: not farm crops | By design | — |

## Fixed
- 18 Dec 2026: build dropped crops without a recent report (101 of 146) → now kept with dated last prices.
- 18 Dec 2026: CI data check failed (a district offered without a price series) → every offered district has a series.
- 18 Dec 2026: dal records untagged → mapped to the new dal commodities (1,086 rows re-tagged).
- 17 Dec 2026: SHAP explanations did not add up with categorical districts → district used as a number; exactness checked in every build.
