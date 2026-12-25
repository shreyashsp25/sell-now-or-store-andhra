# Testing report

Latest verified results. Commands and status words as in `CLAUDE.md`. Replace this file's tables after every phase;
keep older runs only as one line in "History".

## Run of 25 Dec 2026, afternoon (second re-test: 104, 103, 86, 84, 105, 88, 90, 89, quick fixes, still-open items)

| Check | Command / place | Result | Status |
|---|---|---|---|
| Unit tests | `npx vitest run` | **158 / 158** (new: FPO cost split and trips, offer above the mandi, one price per mandi and odd prices, Ask value/outlook/variety/weather, mill floor) | PASS |
| Type check / build | `npx tsc --noEmit -p .`, `npm run build` | no errors; built | PASS |
| New: this re-test | `test_retest3.py` | **39 / 39** (MSP whatever the advice and exact, high and per-kg offers, nearest ≤ 100 km, odd price never best, FPO split and trips, district alerts, stock case, Ask, mill example) | PASS |
| Layout + contrast | `layout.py` (`audit.js` + `contrast.js`) | **0 issues**, every screen, 360/390 px, EN/TE | PASS |
| Every other suite | test_switch 20/20 · test_advice_agree 79/79 · e2e2 42/42 · roles 69/69 · market 21/21 · master 46/46 · guest 22/22 · storage 16/16 · ask 17/17 · journeys 64/64 · units_verify 132/132 · board 16/16 · catalogue 12/12 · finder 19/19 · help 4/4 · jump 5/5 · loggedin 18/18 · names 8/8 · outlook 22/22 · outlook_kinds 18/18 · picker 10/10 · providers 17/17 · quantity 30/30 · short 14/14 · signals 13/13 · translit 1/1 · units 38/38 · unitsize 8/8 · variety 18/18 · varpicker 18/18 · wxlive 19/19 | all pass | PASS |
| Database | migration `p8_alert_district` | dry run: district medians match the app (Kurnool groundnut ₹7,409, 24 Dec); `push_due()` anon execute **false**, service_role **true**, returns `[]` | PASS |
| Data check | `check_places()` | 253 points, all within 130 km of their district | PASS |

**Bugs found by the tests and fixed:** a failed price check showed "no price found anywhere" and was kept for the visit
(test_finder under load; now retried once, never cached, said plainly); the longer "Ask about MSP first" stamp stuck out
of its card (test_wxlive); long current district names did not fit the district board in Telugu (test_variety).
**Checker fixed:** `audit.js` looked only at the nearest closed fold, so a card inside a closed fold inside another was
reported as overlapping; it now uses the browser's visibility check (a planted real overlap is still reported).
**Test expectations changed on purpose:** the distance hint wording (102); no "Last price here" button when no mandi is
within 100 km, the last price is shown at once (90); the custom range uses month lists instead of the browser's month
box (32).

## Run of 25 Dec 2026 (owner's follow-up: 7 problems)

| Check | Command / place | Result | Status |
|---|---|---|---|
| Unit tests | `npx vitest run` | **145 / 145** (new: Parvathipuram, Madanapalle, Markapur at their towns; every mandi point within 130 km of its district) | PASS |
| Type check / build | `npx tsc --noEmit -p .`, `npm run build` | no errors; built | PASS |
| New: price never carries over | `test_switch.py` | **20 / 20** locally; on the live site before the fix 13 / 20 (paddy showed groundnut's ₹7,410; mill cotton got paddy's ₹2,450) | PASS |
| New: advice agrees with its scale; below MSP | `test_advice_agree.py` (7 crops x 4 money times, EN + TE) | **76 / 76** locally; on the live site before the fix it failed (e.g. groundnut "will not pay more" beside +₹1,175; bare "Sell now" below MSP) | PASS |
| Layout + new contrast check | `layout.py` with `contrast.js` (text below 3:1) | **0 issues** on every screen (360/390 px, EN/TE, normal and big text); found and fixed: time choices, chalkboard links, Prices district label, rent-report storage choices | PASS |
| Every other suite | e2e2 42/42 · roles 69/69 · market 21/21 · master 46/46 · guest 22/22 · storage 16/16 · ask 17/17 · journeys 64/64 · units_verify 132/132 · board 15/15 · catalogue 12/12 · finder 19/19 · help 4/4 · jump 5/5 · loggedin 18/18 · names 8/8 · outlook 22/22 · outlook_kinds 18/18 · picker 10/10 · providers 17/17 · quantity 30/30 · short 14/14 · signals 13/13 · translit 1/1 · units 38/38 · unitsize 8/8 · variety 18/18 · varpicker 18/18 · wxlive 19/19 | all pass | PASS |
| Re-runs | units_verify (weather service answered 429 after the geocoding pass), finder and variety (one slow database answer each under load) | pass when re-run alone | PASS |
| Data check | `check_places()` in `pipeline/master_data.py` on the new points | ok (223 points, all within 130 km of their district) | PASS |

## Run of 24 Dec 2026 (five-user review, 79 issues: `USER_REVIEW_FIXES.md`)

| Check | Command / place | Result | Status |
|---|---|---|---|
| Unit tests | `npx vitest run` | **143 / 143** (19 files; new ask test: mandi names, unknown places, what it cannot do; quantity default = bags) | PASS |
| Type check / build | `npx tsc --noEmit -p .`, `npm run build` | no errors; built | PASS |
| Browser, local build, every suite | `tests/e2e/*.py http://localhost:4173/` (29 suites + layout) | **727 / 729** checks; layout **0 issues** on every screen (360/390 px, EN/TE) | PASS except below |
| Pre-existing, data | `test_outlook_kinds` Coconut (en, te): no tested baseline outlook in the local data | 12 / 14 | FAIL (pre-existing, data; re-check on the live build) |
| Suites re-run after the last fix | e2e2 42/42, layout, test_units_verify, test_guest, test_journeys | see below | PASS |
| Database | migrations `p7_alert_market`, `p7_fpo_member_details`, `p7_alert_market_names` applied | `push_due()`: anon execute **false**, service_role **true**, returns `[]`; short and feed mandi names both match (4 = 4 rows for Adoni groundnut) | PASS |
| Edge function | `push-alerts` v3 | POST without the token → 401 | PASS |
| Secret scan | 66 files to commit | no matches | PASS |
| Deploy | commit f0803d7, Actions run 51643208800 (retrain) | plan, retrain, test/build, Pages, Android, Windows, release: all success; release **app-v3.68** (apk, aab, Windows, Mac); live index generated 24 Dec 18:59 UTC; live master.json 214 mandi points, 259 Telugu names | PASS |
| Live site, after deploy | e2e2 42/42 · test_market 21/21 · test_short 14/14 · test_catalogue 12/12 · test_roles 67/67 · test_ask 16/16 · test_guest 22/22 · layout 0 issues | all pass | PASS |
| Live, test_outlook_kinds | Coconut (en, te) 0 baseline rows: today's models have no passing Coconut outlook in any area. The same rows show on live for Lemon (West Godavari), Lime (Guntur), Mango (Chittoor), EN + TE, 0 overlaps, 0 errors | 12 / 14 | FAIL (test tied to one crop; Known issue 31) |

Per suite: market 21/21 · units_verify 132/132 · e2e2 42/42 · ask 16/16 · board 15/15 · catalogue 12/12 · finder 19/19 ·
guest 22/22 · help 4/4 · journeys 64/64 · jump 5/5 · loggedin 18/18 · master 46/46 · names 8/8 · outlook 22/22 ·
outlook_kinds 12/14 · picker 10/10 · providers 17/17 · quantity 30/30 · roles 67/67 · short 14/14 · signals 13/13 ·
storage 16/16 · translit 1/1 · units 38/38 · unitsize 8/8 · variety 18/18 · varpicker 18/18 · wxlive 19/19.

**Bugs found by the tests and fixed** (not test changes): stamp scale-in widened the page so the bottom tabs moved off
screen (e2e2); mandi alerts saved "Adoni" while the feed says "Adoni APMC" so they could never fire (test_market; app and
`push_due`); storage loss in kg 100x too high (test_picker); "Should I sell?" break-even from raw storage units (test_ask);
an emptied quantity box kept the old amount (test_guest); the paddy helpline lost with the MSP card (e2e2); a twice-folded
"How is this worked out?" overlapped a button (test_market); Telugu overlaps in forecast leads and role descriptions.

**Test expectations changed because the screens changed on purpose** (each still checks the same thing):
the advice now waits for amount and money timing (seed.py, layout, e2e2, test_guest, test_storage, test_wxlive answer
them); per cent → rupees (test_market, test_outlook) and kg (test_picker, ±5% because the stored rates have more digits);
"no forecast" card removed (test_short checks it is absent); test numbers under "For experts" (test_short opens them);
year-old prices shown as "too old" with the year (test_catalogue); MSP as one line (e2e2, test_guest); folded pickers for a
returning farmer (test_master, test_varpicker accept the short label); chart behind "See chart" (layout opens it);
units: bags first, sacks gone (test_quantity); FPO sign-in first and Markets tab (test_roles); "హెచ్చరిక" for alerts.

## Run of 18 Dec 2026 (Part 3.5A: master data)

| Check | Command / place | Result | Status |
|---|---|---|---|
| Unit tests | `npx vitest run` | **82 / 82** (9 files; new `geo.test.ts` 8: 28 districts / 688 mandals, lineage from mandals, every Agmarknet district spelling, model area, **28 districts × 146 crops** with a crop-independent mandi list (run against the live 146-crop index; the local copy has 45), mandi order, names used in two districts) | PASS |
| Type check / build | `tsc`, `npm run build` | no errors; built | PASS |
| Browser, new | `test_master.py` | **46 / 46**: district + mandi first; 28 districts; Markapuram, Polavaram, Konaseema, SPSR Nellore, ASR listed; Telugu search; HQ-town search; crop changed 3 times with the district kept and 28 still offered; no-local-price box (nearby / last / notify, watch saved); mandi sheet grouped by crop status, any-mandi, favourite, search all 272 AP mandis, chosen mandi named in the price line (or said to have no price); Prices tab 28; Telugu labels and names; layout audit; Admin "Districts & mandis" coverage + review (mocked admin); Rice market classes folded | PASS |
| Regression, local build | `tests/run_baseline.sh` | every file passes except `test_catalogue` (local data 45 crops) after two test fixes below; `test_units_verify` 132/132; layout 0 issues | PASS |
| Test fixes (not weakened) | `test_variety`, `test_varpicker` used `.vp-current` for the variety button; the district/mandi buttons now use `.pp-current`. `test_varpicker` assumed ADT 36 / PY 01 never have a live quote; with all 45 days now reaching the phone they sometimes do, so the test removes those two varieties' live rows (it is about varieties without a recent price) | — | — |
| Bug found and fixed in this phase | React error #310 (a hook after an early return) blanked Today in the first build; default district changed farmers' existing default (weather test) → default is again the crop's best-covered area | — | FIXED |
| Database (schema) | `master_schema`, `variety_kinds` applied | tables, RLS, functions, jobs created; `crop_varieties` 742 rows classified | PASS |
| Deploy | Actions run 50314265635 (commit d817551) | master-data step, retrain, tests, build, Pages: success | PASS |
| Database import | `private.master_import_queue()` + `master_import_process()` from the published file | done: 28 districts, 688 mandals, 189 committees, 272 markets, 457 aliases, 3,785 history rows | PASS |
| Coverage queries (Part 3.5A §12) | SQL on the live database | official AP districts (LGD) **28**; stored **28**; exposed through the API (anon) **28**; visible in the app **28** (`test_master.py`, live); committees **189** (188 placed); yards **231**; sub-yards **2**; Rythu Bazars **39**; markets placed **258 / 272**; verified coordinates **0**; commodities **146**; variety entries **742** (293 cultivar/official/local, 126 class/grade/form/brand/size, of which 2 grades; 323 unresolved); unmatched geography in review **15** (14 markets, 1 committee); live rows not matched to a market **0 of 47,519**; market × commodity pairs **4,092** (335 currently reporting, 172 this year, 3,585 historical) | PASS |
| Directory independent of the crop | `rpc/market_directory` Guntur + Paddy vs Guntur + Mango (anon) | same 12 mandis; only order and status differ | PASS |
| RLS | anon | reads masters; cannot read `master_review` (42501); cannot insert into `markets` (401) | PASS |
| Live site, after deploy | `tests/run_baseline.sh https://shreyashsp25.github.io/sell-now-or-store-andhra/` | **BASELINE: ALL PASSED** — unit 82/82; e2e2 41, guest 25, storage 16, variety 18, picker 10, units 38, market 21, board 15, ask 14, unitsize 8, translit, short 13, jump 5, loggedin 18, names 8, help 4, wxlive 13, varpicker 15, catalogue 12, units_verify 132, master 46; layout 0 issues | PASS |
| Scheduled jobs | `master-sync` 20:05 IST, `master-unplaced` 20:10 IST daily; `master-import` Mondays | run by hand once each; scheduled runs not yet observed | NOT TESTED |

**District-by-district coverage (live database, 18 Dec 2026)** — committees from the department list (pre-Dec 2025);
yards / sub-yards / Rythu Bazars are the places Agmarknet has reported; "reporting latest day" = 18 Dec 2026.

| District | Committees | Yards | Sub-yards | Rythu Bazars / other | Reporting latest day | Old records only | Committees with no price source | Mandals |
|---|---|---|---|---|---|---|---|---|
| Alluri Sitharama Raju | 2 | 3 | 0 | 0 | 3 | 0 | 0 | 11 |
| Anakapalli | 4 | 6 | 0 | 0 | 6 | 0 | 0 | 24 |
| Ananthapuramu | 7 | 9 | 0 | 0 | 8 | 0 | 0 | 32 |
| Annamayya | 8 | 10 | 1 | 0 | 8 | 0 | 0 | 25 |
| Bapatla | 6 | 7 | 0 | 0 | 6 | 1 | 0 | 20 |
| Chittoor | 6 | 8 | 1 | 1 | 8 | 1 | 0 | 28 |
| Dr. B.R. Ambedkar Konaseema | 8 | 11 | 0 | 2 | 7 | 4 | 0 | 19 |
| East Godavari | 5 | 7 | 0 | 2 | 6 | 2 | 0 | 22 |
| Eluru | 9 | 9 | 0 | 1 | 8 | 1 | 0 | 28 |
| Guntur | 7 | 8 | 0 | 4 | 5 | 4 | 0 | 18 |
| Kakinada | 8 | 10 | 0 | 0 | 8 | 1 | 0 | 21 |
| Krishna | 10 | 12 | 0 | 1 | 12 | 1 | 1 | 26 |
| Kurnool | 5 | 7 | 0 | 2 | 7 | 2 | 0 | 27 |
| Markapuram | 6 | 6 | 0 | 0 | 6 | 0 | 0 | 21 |
| Nandyal | 7 | 8 | 0 | 0 | 8 | 0 | 0 | 30 |
| NTR | 6 | 6 | 0 | 2 | 6 | 2 | 0 | 20 |
| Palnadu | 10 | 12 | 0 | 0 | 11 | 0 | 2 | 28 |
| Parvathipuram Manyam | 4 | 4 | 0 | 0 | 4 | 0 | 0 | 15 |
| Polavaram | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 12 |
| Prakasam | 6 | 7 | 0 | 1 | 7 | 1 | 0 | 28 |
| Sri Potti Sriramulu Nellore | 7 | 8 | 0 | 1 | 7 | 1 | 0 | 36 |
| Sri Sathya Sai | 6 | 8 | 0 | 0 | 8 | 0 | 0 | 32 |
| Srikakulam | 12 | 14 | 0 | 0 | 11 | 2 | 0 | 30 |
| Tirupati | 11 | 13 | 0 | 0 | 12 | 1 | 0 | 36 |
| Visakhapatnam | 2 | 4 | 0 | 8 | 3 | 9 | 0 | 11 |
| Vizianagaram | 7 | 8 | 0 | 3 | 8 | 3 | 0 | 28 |
| West Godavari | 10 | 10 | 0 | 0 | 9 | 0 | 0 | 20 |
| YSR Kadapa | 9 | 11 | 0 | 1 | 11 | 1 | 0 | 40 |
| **Total (28)** | **188** | **231** | **2** | **25 placed + 14 unplaced** | **204** | | **3** | **688** |

Against official counts: committees 188 placed of 214 stated by the department (list predates Dec 2025); yards +
sub-yards 233 of 324 stated; e-NAM 33 stated, not flagged per market (list not reachable).


## Verification of the measurement system phase (18 Dec 2026, evening)

### Step 1: requirement checklist
| # | Requirement | Status | Files | How verified | Result |
|---|---|---|---|---|---|
| 1 | Weight units g, kg, quintal, tonne | PASS | `web/src/lib/units.ts` | unit tests | all convert; g in the engine, farmer sees kg/quintal/tonne |
| 2 | Packages: bag, sack, gunny bag, crate, box, carton, basket, bale, custom | PASS | `units.ts`, `UnitPicker.tsx`, `Report.tsx`, `unit_reports` check | unit tests; browser: every package × 40 kg on the button; report form lists all 8; DB check refuses others | all pass |
| 3 | Count units piece, dozen, hundred, thousand, bunch, bundle, lot | PARTIAL | `units.ts` | unit tests (never become kg; bunch ≠ bundle) | engine done; no crop is offered a count unit because no source states that an Andhra crop is reported per count (coconut stays "unverified") |
| 4 | Volume (litre) | PARTIAL | `units.ts` | unit tests (litre ↔ ml, never kg) | engine only; no litre-priced commodity in the feeds |
| 5 | Package weights 20…100 kg + custom | PASS | `PACK_SIZES`, `UnitPicker.tsx` | browser: all 13 presets; typed 0 / −5 refused, 600 capped at 500, 12.5 kept | pass |
| 6 | Research local trading conventions | PARTIAL | `unit_rules`, registry row 9d | 4 sourced tomato rules (Madanapalle 25 kg crate; 15 kg box in 3 markets) | paddy 80 kg hint has no saved source (KNOWN_ISSUES 15); few markets covered |
| 7 | Location-aware mapping (crop, variety, stage, state, district, market, practice, source unit, farmer preference) | PARTIAL | `unit_rules`, `unit_rule_for`, `pickRule`, `sel.units` | unit + SQL tests: market > district > state, variety > crop, expiry, unverified, duplicates | stage is stored but not used in look-up (the app has no stage input; fresh/dry are separate crops); no "trading practice" / "source unit" columns; preference is per crop, not per variety |
| 8 | Monitor incoming records for unit changes | PARTIAL | `check_unit_shifts`, `unit_anomalies`, cron `unit-shift-check`, `health_check.py` | manual runs of the job's exact command (13 flags, re-run adds 0); health-check warning | scheduled run itself NOT TESTED (first at 19:50 IST) |
| 9 | Effective dates + history of rules | PASS | `unit_rules.valid_from/valid_to`, `log_change` trigger | DB test: rule ended → not used after, used before; 2 history rows for insert + update | pass |
| 10 | Central engine with the owner's examples | PASS | `units.ts` | unit tests + live calculator: ₹3,000/q = ₹30/kg = ₹1,500/50 kg = ₹2,250/75 kg = ₹2,400/80 kg = ₹30,000/t | pass |
| 11 | Gross / net / tare, package deductions, mixed and loose, custom net | PASS | `packageNet`, `totalKg`, `Calc.tsx` | unit tests; browser: 82 − 1 − 1 = 80 kg; 10×80 + 4×75 + 12.5 = 1,112.5 kg; remove a lot | pass |
| 12 | Never assume weights; never count → kg; reported vs physical | PASS | `unit()`, `convertPrice`, UI "Done" disabled without weight | unit + browser tests | pass |
| 13 | Original and normalised prices stored separately | PASS | `mandi_prices.price_unit`, `mandi_prices_clean.price_per_kg` | REST check: per kg × 100 = modal for every row read | original kept; per kg is calculated in a view (not a stored column) |
| 14 | Same conversion everywhere; unit changes never make artificial moves | PASS | `mandi_weekly` (ML input), `live.ts`, `Market.tsx` (alerts), forecasts | pipeline `fetch_live`: Vemuru maize week of 3 Aug = ₹2,410 (old view gave ₹245, a fake 90 % crash); % move identical in every unit (unit test) | pass |
| 15 | Simple selector, remembered per crop, details folded | PASS | `UnitPicker.tsx`, `Today.tsx` | browser (6 widths × 2 languages) | pass |
| 16 | Automated tests and documents | PASS | tests below; all documents | — | pass |

### Steps 2–9: what was run
| Check | Command / place | Result | Status |
|---|---|---|---|
| Type check | `npx tsc --noEmit -p .` | no errors | PASS |
| Build | `npm run build` | built | PASS |
| Dependencies | `npm ls --depth=0`, `npm audit --omit=dev` | no missing/invalid packages; 0 vulnerabilities | PASS |
| Lint | — | no linter configured | NOT APPLICABLE |
| Static analysis | `npx knip` (one-off, not added) | no broken imports; 2 i18n keys left unused by this phase (fixed); the working panel duplicated `steps()` (fixed); 11 older unused exports (not from this phase, left) | PASS after fixes |
| Secret scan | grep `eyJhbGciOi`, `sb_secret`, `ghp_`, `gho_`, `PRIVATE KEY`, key prefix | clean | PASS |
| Unit tests | `npx vitest run` | **74 / 74** (8 files): units 42 (empty, invalid, missing, boundary, 80,000,000.5 kg, decimals, duplicates, text values, edges), translations 3 (all ~600 strings in both languages, same placeholders, unit strings in Telugu script) | PASS |
| SQL = TypeScript | `unit_shift_guess` at 10^1.15, 10^1.16, 10^-0.85, 4.99, −3, null | same as TS after a fix | PASS |
| Integration | anon REST: `unit_rules`, `rpc/unit_rule_for`, `mandi_prices_clean`, `rpc/unit_anomaly_list`; pipeline `fetch_live` | rules as numbers; Punganur box = 15; Vemuru maize 11 raw → 7 clean, min ₹2,400; anon admin list empty; anon insert 401 | PASS |
| Database | DO-block tests rolled back | insert/retrieve/update, 2 history rows, timestamps, 9 constraint violations refused, duplicate flag refused (PK), bad reviewer refused (FK), job re-run adds 0, no stored price changed (0 non-quintal rows) | PASS |
| Migration re-run | whole `units_schema.sql` in a rolled-back transaction | no error; still 4 rules, 13 flags, 1 job | PASS |
| Frontend + failures + responsive | `test_units_verify.py` (local build) | **132 / 132**, three runs in a row: keyboard (Enter/Escape), close/outside tap, every unit, package and preset, typed weights, working panel, calculator lots/loose/remove/empty; 320/360/390/430/768/1280 px × EN/TE (no overlap, sheet fits, targets ≥ 36 px, page never wider than the screen, no console errors); rules API 500 / invalid JSON / empty / text weight / expired / 6 s slow; backend unreachable; offline after load + offline reload; admin Units (review, add with source, verify, end, never delete) and report form, EN + TE | PASS |
| Missing configuration | build with empty Supabase settings | before: blank app (`supabaseUrl is required`); after fix: "The app is not connected to its database" in both languages, no errors | PASS after fix |
| Regression, local build | `tests/run_baseline.sh http://localhost:4173/` | 20 of 21 files pass (e2e2 41, guest 25, storage 16, variety 18, picker 10, units 38, market 21, board 15, ask 14, unitsize 8, translit, short 13, jump 5, loggedin 18, names 8, help 4, wxlive 13, varpicker 15, units_verify 132, layout 0 issues) | PASS |
| `test_catalogue.py` local | same | 11/12: local data has 45 crops (CI builds 146) | FAIL (environment; passes on the live site, last run 12/12) |
| Scheduled job `unit-shift-check` | cron 19:50 IST | not yet run on its own | NOT TESTED |

### Bugs found by this verification and fixed
1. Prices under ₹100 were shown in whole rupees (₹24 per kg for ₹2,430/q; true ₹24.30): `inr()` always rounded. Now paise below ₹100.
2. `unitShiftGuess` disagreed with SQL exactly at the edge (float rounding): tolerance added; both tested.
3. "How is this worked out?" re-implemented the steps instead of using the tested `steps()`: now uses it.
4. Phones could keep a page wider than the screen (373 px on 360 px) after the verdict stamp's entry animation; taps then missed buttons (seen in about 1 load in 3). Verdict card now clips sideways.
5. Offline: crop data loaded from the newer GitHub Pages copy was never kept for offline use (Workbox RegExp rule did not apply to another origin); on a first visit nothing was kept because data loaded before the offline helper started; offline, the app then chose the copy it could not read. All three fixed; offline reload now shows the price.
6. An empty Supabase setting crashed the whole app; now shows the "not connected" message.
7. Telugu board title touched the line above at 768 px+ on 2× screens; Telugu admin rule rows squeezed text to 31 px; sheet Close button 32 px high. Fixed.
8. Two translation keys became unused in this phase; removed / used.

**Test changes:** `test_units_verify.py` is new. No existing check was removed or loosened.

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

## Run of 19 Dec 2026 (Prompt 1, forecasting for every crop; local build against the live database)

**Training (real, this machine, 2 CPUs):** `pipeline/pooled.py --quick`: 983,681 origins, 673 series, 7 horizons x 3
quantiles in 430 s; beats "no change" at every horizon on 2023+ test rows (MODELS.md table). `pooled_compare.py`:
LightGBM 0.0934 / XGBoost 0.0937 / CatBoost 0.0941 at 7 days; cold-start and held-out districts in `data/pooled_comparison.csv`.
`build_models.py`: 146 crops, export exact (largest difference 0.00e+00). `coverage_report.py`: 146 assessed, 42 with a
tested numerical forecast (30 own model + 12 shared-model outlooks after the thin-series rule), 146 with decision tools.

**Commands:** vitest **111/111** (+4 `OutlookCard.test.ts`); tsc 0; build OK. Baseline: all suites pass, new
`test_outlook.py` **22/22** (Wheat, Eluru / Bhimadole, EN + TE, 360 px + 1280 px), `test_quantity.py` 30/30,
`test_units.py` 38/38, `layout.py` 0 issues (after fixing Telugu line height in the outlook rows, found by the big-text run).
- `test_wxlive.py` 11/13 and `test_units_verify.py` 119/132: **BLOCKED (external)**. Open-Meteo answered 429 "Daily API
  request limit exceeded" to this test machine after the day's many runs (checked with curl). The app showed its
  "Live weather is not available right now" fallback as designed; the failing checks are the live temperature and
  "no console errors" (the 429 itself). Not caused by this change; re-run tomorrow / on the live site.
- Wheat finding during testing: the first outlook for Eluru came from Telangana (one market, 13 days in 60) and showed
  +28% next day. Fixed at the source: each shown geography must pass on its own test rows, and a state with < 2 markets
  or < 8 days in 60 is not used. Eluru now gets Karnataka (6 markets, daily), labelled "not a local forecast".

## Run of 19 Dec 2026 (Part 3.5C.1, quantity units; local build against the live database)

**Commands:**
- `npx vitest run`: **107/107** (95 + 12 new in `lib/quantity.test.ts`: the 20 required cases at a fixture price of
  ₹3,000/q, plus counts, volume, gross/tare, exact paise, per-crop memory). `npx tsc --noEmit -p .`: 0. `npm run build`: OK.
- `tests/run_baseline.sh http://localhost:4173/`: every suite passes except `test_catalogue.py` 11/12 (known local-only:
  45 crops in the local build). New `test_quantity.py` **30/30** (EN + TE, 360 px and 1280 px), `test_units.py` 38/38,
  `test_finder.py` 18/18, `test_varpicker.py` 18/18, `e2e2.py` 41/41, `layout.py` 0 issues.
- During development: `test_units.py` first failed 4 checks because the calculator no longer took its bag weight from the
  price unit; the calculator now pre-fills from the farmer's quantity entry, or, when there is none, only the bag size
  the farmer already gave (the count stays empty). Re-run: 38/38.
- Layout: at 360 px the amount box was too narrow with the unit dropdown on the same row ("60" cut); on phones the unit
  now sits under the amount. Re-checked: 0 overlaps.

**Before / after (live site before, local build after; Eluru, Paddy; Guntur, Rice Sona Masuri):**
- Before: "How much crop?" with quintals only; Wheat in Eluru → "Weather in Visakhapatnam"; Rice: "₹6,000 · last price
  of this variety" (per quintal, no unit) beside "₹6,400 per 80 kg bag" (all varieties, 10 Dec) under "Today's price".
- After: amount + unit dropdown + weight per bag + "Total weight / Total estimated value"; "Weather in Eluru" for every
  crop; "₹4,800 / 80 kg bag · last price of this variety · 29 Oct 2026"; "Price of all Rice varieties together";
  heading "Previous market price · 10 Dec 2026".

**Database:** `saved_decisions.quantity_entry` (jsonb, checked shape) added; existing row count unchanged (1).

## Run of 19 Dec 2026 (Part 3.5C, local build against the live database)

**Commands:**
- `npx vitest run`: **95/95** (93 + 2 new `PriceFinder.test.ts`).
- `npx tsc --noEmit -p .`: 0 errors. `npm run build`: OK.
- `tests/run_baseline.sh http://localhost:4173/`: all suites pass except `test_catalogue.py` 11/12 (known: the local
  build has 45 crops; passes on the live site), after two test corrections below. `test_finder.py` 18/18 (5 new stale-
  history checks), `test_varpicker.py` 18/18, `test_providers.py` 17/17, `test_master.py` 46/46, `e2e2.py` 41/41.
- Corrections (root causes, not weakened):
  - `test_varpicker.py` expected a 2019 quote to be shown as the variety's price; Part 3.5C requires it folded away.
    Now checks "Price currently unavailable" and that the dated 2019 quote is still reachable in the details.
  - `test_providers.py` built its 45-day window from the local (IST) date while the database uses UTC; around
    midnight IST the counts differed (3,143 vs 3,078). Now uses the UTC date: 3,143 = 3,143.

**Database checks:** `market_observations_private` as `anon`: permission denied (PASS). ChilliYard run: fetch_log 949,
HTTP 200, 15 rows; a second parse of the same page added 0 rows (dedupe PASS). Secret scan of changed files: clean.

## Run of 18 Dec 2026 (Part 3.5B)

**Commands:**
- `npx vitest run`: **93/93** (82 before + 11 paging tests).
- `npx tsc --noEmit -p .`: 0 errors.
- `npm run build`: ok.
- `tests/run_baseline.sh http://localhost:4173/` (local build, live database). All passed except one:
  - e2e2 41;
  - guest 25;
  - storage 16;
  - variety 18;
  - picker 10;
  - units 38;
  - market 21;
  - board 15;
  - ask 14;
  - unitsize 8;
  - short 13;
  - jump 5;
  - loggedin 18;
  - names 8;
  - help 4;
  - wxlive 13;
  - varpicker 17;
  - units_verify 132;
  - master 46;
  - **providers 17 (new)**;
  - **finder 12 (new)**;
  - catalogue **11/12**. The failing check is local only: the local build has 45 crops (CI data is not local). It passes on the live site; see the live run below.
- layout.py did not finish inside the 10-minute limit of the local run; it ran on the live site after deploy.

**Changed tests (behaviour changed by design, no check removed):**
- **test_varpicker:**
  - varieties with no price at all are now folded (the check asserts the fold and opens it);
  - the price card asserts the new level-F finder line and still requires the "all varieties" label;
  - it also mocks `rpc/crop_quotes` and `rpc/price_discovery` the same way as before.
- **test_master:** selector narrowed to the label fold (`.vp-labels:not(.vp-unpriced)`), because a second fold now exists.

**Database checks (test_providers.py, anon key):**
- crop_quotes(Paddy, 45) = 3,143 = exact count, no duplicates.
- Levels: BPT 5204 / Visakhapatnam → A; Basmati-370 → F (archive, "older"); unknown variety → I; only H is "all varieties".
- price_history_summary 12,045 rows (Rice 596).
- price_revisions, ingestion_jobs and ingestion_log are refused to anon (401).
- Unverified locations are hidden; refresh_status is not callable from the API; admin_retry_failed is refused.

**Bugs found by these tests and fixed:**
- price_discovery failed from the app ("DELETE requires a WHERE clause", a safety setting of the API roles).
- price_discovery took 8.1 s for Paddy (variety_key per row) → 0.33 s.
- Telugu finder text overlapped the price → fixed (line height and padding).

**Performance (live API):**
- crop_quotes Paddy 45 days: 1.46 s, 47 KB gzip, 1 request (before: 4 requests of 1,000 rows).
- crop_quotes Rice: 0.98 s.
- price_discovery Rice / Sona Masuri: 1.62 s.
- price_discovery Paddy: 0.33 s in the database.
- refresh_status: 2.1 s.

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

## Prompt 2 (19 Dec 2026)
- vitest 120/120 PASS (new: priceSource 6, AdminNetwork CSV parser 3, BPT variety cases); tsc PASS; build PASS.
- Browser baseline on the local build: 520 of 521; the one FAIL (test_finder) asserted the old BPT 5204 = "B P T"
  mapping; test updated to the approved rule ("B P T" is key `bpt`; BPT 5204 never shows "B P T" rows), re-run 19/19 PASS.
  test_outlook 22/22, new test_outlook_kinds 18/18 (statistical note, baseline "No forecast", EN + TE, 360 px, overlap 0).
- Database access checks (as anon / signed-in non-admin): anon cannot insert offers, read private observations,
  read contributors or write the review queue; anon sees no unverified offers; a user cannot register as verified. PASS.
- Pipeline: pooled build (method selection) PASS; export check largest difference from scikit-learn = 0.
- Not tested: signed-in contributor offer/receipt upload end to end (needs a real contributor account).

## Prompt 3 (19 Dec 2026)
- Feature fixtures: tests/pipeline/test_external_features.py 27/27 PASS (yield up/down, revision lag, 20% export growth,
  10%->15% tariff and expiry, heavy rain next-day availability, crude rise, missing != 0, rumours excluded).
- Real data: tests/pipeline/real_feature_check.py: 116 of 130 features with real values (6 crops); World Bank Nov 2026 wheat
  price enters exactly on its availability day (PASS); USDA marketing year lag applied.
- Database: real requests parsed and stored for 8 database sources; DGFT 222 notices parsed with HS-to-crop mapping;
  duplicates (English/Hindi PDFs) merged; stale FAO file detected (HTTP 200, data ended 2018) and replaced.
- Archive: v1 and v2 checksums 4,279 / all files PASS, restore from private Storage PASS (SHA-256 equal), 1,200/1,200 daily
  medians reproduced; bucket not publicly readable (HTTP 400 on the public URL).
- App: vitest 123/123, tsc, build PASS; test_wxlive 15/15 (new: shared cache used, phone makes no weather request),
  test_outlook 22/22.
- 22 Dec follow-up: full local browser baseline 593 of 596 + layout 0 issues; the 3 failures are live Open-Meteo calls
  answered 429 from this workspace (external; same tests pass in mock mode: test_wxlive 19/19). New test_signals 13/13
  (EN/TE, sources and dates, no card without verified signals). Real-data features: 139/139 with values (Paddy, Cotton),
  NDVI and rainfall anomaly included. Daily build: World Bank 3,984, USDA 18,594, holidays 754 imported into the database.

## Prompt 4 (22 Dec 2026, local build http://localhost:4173/ + live database)
- vitest 125/125 (new: net proceeds, break-even price), tsc clean, `npm run build` OK.
- Pipeline fixtures: tests/pipeline/test_external_features.py 35/35 (new: SCR publication-date availability, flagged
  rows unused, no constant news columns, news missing before the feeds existed).
- Browser baseline (28 scripts): all pass except test_wxlive and test_units_verify, which got HTTP 429 from
  api.open-meteo.com for this test machine's IP (external rate limit; the app falls back as designed). test_guest
  "LED price board" and e2e2 failed before the fix because `mandi_weekly` timed out (3 s); after the new
  `mandi_weekly_recent` view: test_guest 25/25, e2e2 41/41.
- Model ablation: pipeline/ablation.py (results in MODELS.md); production model not changed.
- Prompt 4 continued: tests/e2e/test_journeys.py (journeys A-L, real database, controlled weather) 58/58;
  test_wxlive 19/19 and test_units_verify 132/132 with a controlled Open-Meteo reply; pooled.py routed smoke test
  (5 crops) end to end; vitest / tsc / build re-run after the prices-only offer field.
- Prompt 4 final (22 Dec 2026): vitest 126/126, tsc, build; test_journeys.py 60/60 (A-L + mandi card EN/TE);
  interstate_daily migration: training inputs identical (849,415 rows) and a 5-crop train + forecast run identical
  (predictions and 348 score rows) between database and archive paths; restore of 2001 matched the fingerprint;
  interstate cycle: verify-only and real runs (refusals for Andhra Pradesh / incomplete / unverified groups checked).
