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
| 14 | 8 mandi quotes flagged as reporting-unit changes (Vemuru maize ₹240 vs ₹2,400; Araku turmeric and ginger; Kurnool black gram ₹999 vs ₹7,419) are kept out until reviewed | The black gram one may be a typo of a real price rather than a unit change | Open | Admin → Units: mark each "unit change" or "genuine" |
| 15 | The paddy "80 kg bag in Rayalaseema" starting value (shipped earlier) has no saved source link; a fresh search did not find the article again | The hint may be unsupported | Open | Find the source or replace it with approved farmers' reports; it is not stored as a `unit_rules` row until then |
| 16 | The monitor compares with the same series' previous 60 days; a series that starts with wrong-unit quotes (Chandragiri jaggery: ₹100 median) makes the right price look like the outlier | Wrong flag of kind "outlier" (kept in the app, review only) | Open | Admin review; consider a district-level median as a second check |
| 17 | Coconut, tender coconut and copra stay "unverified": no conversion offered | Farmers see per-quintal only | By design | Needs a source stating the unit Agmarknet uses for these |
| 18 | `unit_rules.stage` is stored but the look-up ignores it; no columns for "trading practice" or "source unit"; unit preference is per crop, not per variety | Two rules for the same crop that differ only by stage would collide | Open | Add stage to the look-up when the app asks for it |
| 20 | Market committee list predates Dec 2025 (191 of the 214 the department states); the full list of 324 yards / sub-yards, Rythu Bazars, e-NAM membership, addresses and coordinates are not available to us (market.ap.nic.in and the e-NAM page did not load) | Directory incomplete: Polavaram district shows 1 yard and 0 committees | BLOCKED | Get the department's yard list (PDF/Excel) or access to market.ap.nic.in; add rows through Admin or the master file |
| 21 | 14 markets and 1 committee have no current district (urban Rythu Bazars named only by locality, archive-only villages) | They are in the directory under their old district but not in any current-district list | Open | Admin → Districts & mandis review queue |
| 22 | Telugu district names written from standard spellings (`te_checked = false`) | Possible spelling differences | Open | Telugu reader to confirm; mark `te_checked` |
| 23 | 323 variety labels unresolved by the classifier (mostly local names) | Shown in the main list with no class | Open | Admin → Varieties: set the kind |
| 24 | Forecast models still on the 13 older districts; a current district formed from two older districts uses its larger part (labelled) | Bapatla's Prakasam half sees the Guntur-area forecast | By design for now | District-level models need enough history per current district |
| 19 | 11 older unused exports (knip) | None at run time | Open | Clean up in a refactor phase |

## Fixed
- 18 Dec 2026 (verification): prices under ₹100 shown without paise; SQL/TS edge mismatch; working panel duplicated `steps()`; page wider than the phone after the stamp animation (taps missed); offline crop data not kept (other-origin rule, first-visit timing, copy choice); empty Supabase setting crashed the app; Telugu board title / admin rows / sheet Close target.
- 18 Dec 2026: build dropped crops without a recent report (101 of 146) → now kept with dated last prices.
- 18 Dec 2026: CI data check failed (a district offered without a price series) → every offered district has a series.
- 18 Dec 2026: dal records untagged → mapped to the new dal commodities (1,086 rows re-tagged).
- 17 Dec 2026: SHAP explanations did not add up with categorical districts → district used as a number; exactness checked in every build.
