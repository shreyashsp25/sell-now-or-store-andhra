# Known issues

Open items only; move fixed ones to the bottom with the date. Updated **25 Dec 2026** (owner's follow-up report, see the bottom; five-user review: `USER_REVIEW_FIXES.md`).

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
| 23 | 105 variety labels still unresolved (was 323; 218 classified by rules in 3.5B, all marked for review) | Shown in the main list with no class | Open | Admin → Varieties: set the kind; check the 218 rule-classified labels |
| 24 | Forecast models still on the 13 older districts; a current district formed from two older districts uses its larger part (labelled) | Bapatla's Prakasam half sees the Guntur-area forecast | By design for now | District-level models need enough history per current district |
| 19 | 11 older unused exports (knip) | None at run time | Open | Clean up in a refactor phase |
| 25 | Telugu mandi names: 120 of 272 written by the app team (`te_src = manual`: 107 towns + 13 Rythu Bazars named after landmarks), 2 letter-by-letter (`translit`) | A spelling may differ from local use | Open | Telugu reader checks `data/master/telugu_names_manual.csv`; more Wikidata look-ups (rate-limited from the cloud workspace; the same query from the owner's Mac was stopped by a safety check) |
| 26 | 19 of 272 mandis have no map point (was 58, then 49); their distances use the district centre (labelled "distance between district centres") | Distances for those mandis are rough | Open | Add points to `data/master/market_places.csv` with a source (department yard list, OpenStreetMap) |
| 27 | No buyer-seller marketplace (review issue 59): the Buyer role compares mandi prices and links verified offers only | Buyers cannot contact sellers in the app | BLOCKED | Owner's decision; needs moderation, contact rules and a privacy review |
| 28 | Alerts by WhatsApp or SMS, and SMS one-time codes for phone numbers (review issues 76, 79), need paid services | Guests get in-app checks only; numbers are not verified | BLOCKED (paid; ₹0 budget) | Phone notifications (web push) work for signed-in users; PIN resets need an admin call back |
| 29 | Mill "Fill an example" exists for rice only (FCI 67% outturn); other crops have no official outturn figure we can cite | Other mills start from empty boxes | Open | Add an example when a sourced figure is found |
| 30 | Distances are straight line x 1.3 (a common road factor), not road routes | A hill or river crossing can be longer | By design (no paid routing API) | Labelled "about" |
| 31 | ~~`test_outlook_kinds.py` tied to Coconut~~ | Fixed 25 Dec 2026: the test takes the first of several crops with such rows today | Fixed | — |

| 25 | Andhra history on data.gov.in is thin before 22 Jul 2026 (20–60 markets a day) | Older prices exist for fewer markets | Provider limit | Agmarknet 2.0 reports need an authorised token (CAPTCHA); CEDA API needs the owner's registration (non-commercial) |
| 26 | 10-year backfill still running (267 / 3,411 days on 18 Dec 23:03 IST) | Daily history before Jul 2025 not yet in the table | In progress | Automatic; Admin → Price sources & jobs shows progress |
| 27 | Supabase backups and storage limit could not be read through the connection | Unknown recovery point; backfill adds ~175 MB | Open | Owner: check the plan's backups and the 500 MB limit (database ~86 MB now, ~260 MB after the backfill) |
| 28 | No verified market coordinates or addresses | No distance or route features | Blocked | Admin verifies OSM candidates; official yard list needed |
| 29 | Receipt upload / OCR not built; contributions_v2 off | Only the simple price report form works | Open | Storage bucket with private access, upload UI, OCR service |
| 30 | e-NAM flags as of 30 Jul 2024 | Newer e-NAM additions not flagged | Open | Re-check with each new parliamentary answer |
| 31 | 10 scheduled jobs have not reached their first run (weekly / new) | Their automation is NOT VERIFIED | Open | Check AUTOMATED_INGESTION_REPORT.md jobs after 21 Dec |
| 32 | No private price source has granted permission | ChilliYard trade rates are stored admin-only and never shown to farmers | Open | Owner decides whether to ask ChilliYard (DATA_PROVIDER_ACCESS_PLAN.md §1) |
| 33 | Agmarknet names Guntur chilli by colour, not seed variety; no "Teja", "BPT 5204" or "Banganapalli" rows | Variety prices for these come only from history or trade quotes | Open | Ask AP Marketing / AMCs for variety-level data (access plan §1) |
| 34 | Gaman Impex prices are filled by page script | Not connected | Open | Needs a browser renderer or a data endpoint with permission |
| 35 | Commodity Online answers automated requests with a bot check (403) | Not connected (its mandi rows repeat Agmarknet anyway) | Won't fix | — |
| 36 | Private observations have no Admin screen yet | Admins read them with SQL only | Open | Add a read-only list to Admin → Price sources |
| 37 | Full Supabase backups not visible from the tools used | Snapshot tables and rollback SQL are not full backups | Open | Owner checks Dashboard → Database → Backups |
| 38 | Interstate history download is slow (data.gov.in answers in 30-180 s; some time out) | Other-state outlooks for most crops arrive over the coming days | Open | Job `interstate-backfill` retries up to 5 times |
| 40 | Open-Meteo daily limit reached from the test machine (19 Dec) | Live-weather browser checks fail locally; app shows its fallback | Open (external) | Re-run tomorrow |
| 39 | Shared-model outlook is weaker than "no change" for crops whose prices barely move (Ragi, Sesame, Green Gram at 30 days) | Those horizons are hidden | Open | More data or other features |

## Fixed
- 19 Dec 2026 (Prompt 1): `private.mark_day_failed` named its parameter like a column ("status"), so the first failed backfill day stopped `process_responses()` for every job from 18 Dec 19:05 to 21:53 UTC (no prices were lost; queued answers were processed after the fix).
- 19 Dec 2026 (3.5C.1): quantity was always quintals → own unit (kg, quintal, tonne, bags of any weight, crates, counts), all totals from one weight.
- 19 Dec 2026 (3.5C.1): weather followed the crop's history area (Wheat in Eluru showed Visakhapatnam) → the farmer's district.
- 19 Dec 2026 (3.5C.1): "Today's price" over older quotes → heading from the quote's date and place.
- 19 Dec 2026 (3.5C.1): a variety's own price (per quintal, no unit) sat beside a converted all-varieties price → one unit, named, with an "all varieties" note.
- 19 Dec 2026 (3.5C): a price older than a year could be shown as the variety's price in the finder (e.g. 2011) → now "Price currently unavailable", old quote folded in a dated details section.
- 18 Dec 2026 (3.5B): only 6,000 of 12,045 archive summary rows were loaded (no Rice) → full import, count-checked, weekly.
- 18 Dec 2026 (3.5B): coverage table never refreshed (BPT 5204 not "current") → refresh after each feed + hourly.
- 18 Dec 2026 (3.5B): alerts, variety list and Admin lists cut at 1,000 rows → crop_quotes() / fetchAll().
- 18 Dec 2026 (3.5B): "Jaggery" rows (271) not mapped to the crop → mapped.
- 18 Dec 2026 (3.5B): price_discovery failed from the app ("DELETE requires a WHERE clause") and took 8 s → fixed, 0.33 s.
- 18 Dec 2026 (verification): prices under ₹100 shown without paise; SQL/TS edge mismatch; working panel duplicated `steps()`; page wider than the phone after the stamp animation (taps missed); offline crop data not kept (other-origin rule, first-visit timing, copy choice); empty Supabase setting crashed the app; Telugu board title / admin rows / sheet Close target.
- 18 Dec 2026: build dropped crops without a recent report (101 of 146) → now kept with dated last prices.
- 18 Dec 2026: CI data check failed (a district offered without a price series) → every offered district has a series.
- 18 Dec 2026: dal records untagged → mapped to the new dal commodities (1,086 rows re-tagged).
- 17 Dec 2026: SHAP explanations did not add up with categorical districts → district used as a number; exactness checked in every build.

## Prompt 2 (19 Dec 2026)
- 58 crops have no price within 45 days in any tested geography. Cause found for many: the state-page download used
  "Name (Alias)" spellings; the API needs "Name(Alias)". Re-queued with priority; follow-on pages inherit default priority.
- 16 crops fail validation with every method (no model beats "no change" with honest ranges). Shown with prices only.
- Overall selected-method MAE is slightly above pure LightGBM (calibration choice does not always carry to test);
  only per-crop/geo test results decide what is shown, so nothing untested appears.
- No market has verified coordinates; distance uses district centres.
- Telegram, WhatsApp Business, YouTube: BLOCKED (accounts and permissions). OCR: not built.

## Fixed 25 Dec 2026 (owner's report)
- Another crop's or place's price was used after a change (Kurnool groundnut ₹7,410 shown as paddy's, 100 q valued at ₹7.41 lakh): prices and the crop file now belong to one crop; the price box empties when the new crop or place has none (`test_switch.py`).
- Time choices cream on cream (darker-note change): light boxes on chalkboards keep the dark note colour; links on chalkboards are light; `layout.py` now also fails on text below 3:1 contrast (`contrast.js`).
- Mill and Trader kept the previous crop's price (cotton "milled into rice" at a profit): each crop has its own setup and prices; a mill setup made for another crop shows no result (`test_switch.py`).
- Scale and sentence disagreed: the sentence now describes the storing option the scale weighs, and the scale weighs the advised option when the advice is to store (`test_advice_agree.py`).
- Below MSP the advice said only "Sell now": now "Ask about MSP first" with the gap, where to ask, and the advice if no centre buys (Home and the assistant).
- Mandi points: Parvathipuram (~500 km off), Madanapalle (~80 km), Allagadda, Rapur, Rajam, Koduru, Polavaram, Tekkali and others corrected; two district centres were wrong and two missing; the build now stops if a point is over 130 km from its district.
- FPO member form hidden for guests although the page said it works without an account: the form works on the phone, with sign-in offered first.

## Fixed 25 Dec 2026 (second re-test)
FPO cost split and trips (104, 105), MSP whatever the advice and exact comparison (103, 86), high and per-kg offers (84, 93),
odd prices never best (88), nearest mandi within ~100 km (90), newest report per mandi (89), quick fixes 92/94/96/102,
district alerts (100), own-area forecast (98), real storing outcomes (97), Ask (99), current district names (31), one
forecast on Home (13, 20), Telugu leftovers and button text (32, 36), mill example (41). See `USER_REVIEW_FIXES.md`.
