# Development plan: Mandi Desk AP

The persistent plan for turning the app into a continuously updated market-intelligence and decision-support
platform **without** rebuilding it. Read this first, update the checklist (section 10) after every batch.
Companion files: `CLAUDE.md` (the permanent engineering protocol: read first), `IMPLEMENTATION_STATUS.md`
(PASS / PARTIAL / BLOCKED per feature), `KNOWN_ISSUES.md`, `TESTING_REPORT.md`, `ML_VALIDATION_REPORT.md`,
`DATA_SOURCE_REGISTRY.md` (every data source), `ROADMAP.md` (feature status against the original specification),
`MODELS.md` (model comparison details), `MAINTENANCE.md` (yearly chores).

Audit date: **18 Dec 2026** (app release 3.x, commit 46de484).

---

## 0. The one UI rule

The farmer sees **a few plain answers**: today's price for my crop in my unit, sell or wait, where to sell, how much
money I get. Everything else (collecting data, joining sources, features, training, checks) runs **in the background**.
New intelligence enters the app only as a better number or one short sentence on an existing card, in Telugu and
English. No new tabs, no dashboards for farmers, no technical words. Admin tools may be detailed; farmer screens may not.

---

## 1. Existing architecture

```
data.gov.in (Agmarknet)          Open-Meteo                  Hand-kept tables
   │  pg_cron + pg_net            │                           MSP, storage science, quality limits
   ▼  (Supabase, Mumbai)          │                                    │
Supabase Postgres ── mandi_prices (47k rows, Apr 2026 →) ──┐           │
   │  RLS, RPCs, triggers          │                        │           │
   │                               ▼                        ▼           ▼
   │                    GitHub Actions "Mandi Desk app" (daily 20:30 IST)
   │                    pipeline/build_models.py: history panel 2005–Apr 2026 + live weeks
   │                    → quantile models per crop × district (4/8/12 weeks) + short models (1/2/4 weeks)
   │                    → exact export of the trees to JSON (checked equal to scikit-learn)
   │                    → web/public/data/{index.json, crops/*.json}
   │                               │
   ▼                               ▼
React 19 + TypeScript PWA (Vite) ── GitHub Pages; same build wrapped as Android (Capacitor), Windows/Mac (Electron),
   reads live prices from Supabase, runs the forecast trees on the phone (works offline), caches with a service worker
Streamlit dashboard (dashboard/) ── Streamlit Cloud, login-protected, for the project team
```

| Part | What it is | Where |
|---|---|---|
| Frontend | React 19, TypeScript, Vite PWA, React Router (hash), own CSS design system, i18n (`web/src/lib/i18n.tsx`, every string EN + TE) | `web/src` |
| Native shells | Capacitor 9 (Android `.apk`/`.aab`, iOS project), Electron (Windows `.exe`, Mac `.dmg`) | `web/android`, `web/ios`, `web/desktop` |
| Backend | Supabase: Postgres 17, Auth (phone + PIN, no SMS), RLS on every table, SQL RPCs, triggers, pg_cron, pg_net | project `ynokxkmmuxvthlmzjtql` (Mumbai); SQL in `supabase/*.sql` |
| No separate API server | The app talks to Supabase REST/RPC with the public anon key; private work runs in SQL functions | — |
| Pipeline | Python 3.11: pandas, scikit-learn 1.9.1 (pinned), shap | `pipeline/` |
| Scheduling | pg_cron (5 jobs) inside Supabase; GitHub Actions cron (3 workflows) | see section 2.3 |
| Hosting | GitHub Pages (web), GitHub Releases (Android/Windows/Mac files), Streamlit Cloud (dashboard) | — |
| Monitoring | `health.yml` daily 09:17 IST → `pipeline/health_check.py`; failures open a GitHub issue and e-mail the owner. `feed_health()` RPC | `.github/workflows/health.yml` |

### Database tables (18 Dec 2026)

| Table | Rows | Purpose |
|---|---|---|
| mandi_prices | 47,472 | Agmarknet records since 21 Apr 2026 (price, variety, grade, mandi, district, date, fetch time) |
| crop_varieties | 147 | Variety catalogue (EN/TE names, Agmarknet spellings), admin-edited |
| crop_names | 108 | Agmarknet commodity → app crop |
| quality_params / quality_specs | 103 / 10 | Per-crop quality checks; official MSP limits (paddy) |
| profiles, saved_decisions, app_events, feedback, app_settings, guest_counts | small | Users and app use |
| price_reports, storage_rents, unit_reports | 0 | Farmer reports (admin-approved) |
| price_alerts, lot_quality | 0 | Farmers' alerts and lot quality (private) |
| change_history | 20 | Audit trail of catalogue/measurement changes |

---

## 2. How data moves today

### 2.1 Today's mandi prices
1. pg_cron `mandi-current-1` (13:00 IST) and `mandi-current-2` (19:00 IST) call `private.queue_current()`, which sends
   HTTP requests to data.gov.in (`pg_net`) with the key from `private.config`.
2. `mandi-process` (every minute) reads the responses, maps commodity → crop (`crop_names`), and upserts into
   `mandi_prices` (unique per date, mandi, commodity, variety, grade).
3. `mandi-recent` (07:00 IST) re-queues the last 3 days from the variety-wise resource, catching late reports;
   `mandi-backfill` (every 2 min) works through any queued days.
4. The app reads `mandi_prices` directly (last 45 days for the chosen crop), so new prices show **as soon as they land**.

### 2.2 History and retraining
1. History: `data/weekly_panel.parquet` + `extra_weekly_panel.parquet` (2005-01 → 2026-04-20), frozen.
2. Every day at 20:30 IST GitHub Actions runs `build_models.py`: fetches live weeks from Supabase, joins them to history,
   retrains **every** crop × district model from scratch, re-tests on held-out years, decides each crop's tier
   (full / caution / prices only), builds the short forecasts and SHAP explanations, and checks the exported trees
   match scikit-learn exactly. Then the web app is built, tested (unit tests) and deployed; Android/Windows/Mac builds follow.
3. Predictions: the phone evaluates the exported trees for the farmer's own inputs (offline-capable); short forecasts
   are pre-computed in the build.

### 2.3 Scheduled jobs

| Job | When (IST) | Does |
|---|---|---|
| pg_cron `mandi-current-1`, `-2` | 13:00, 19:00 | Fetch today's prices |
| pg_cron `mandi-recent` | 07:00 | Re-fetch the last 3 days |
| pg_cron `mandi-process` | every minute | Store fetched responses |
| pg_cron `mandi-backfill` | every 2 min | Work through queued days |
| GitHub `app.yml` | 20:30 daily + every push | Retrain, test, deploy web, build apps, release |
| GitHub `mac.yml` | after `app.yml`, retried every 3 h | Mac app + iOS compile (Mac runners are often busy) |
| GitHub `health.yml` | 09:17 daily | Health check, keeps the workflows from being disabled after 60 quiet days |

---

## 3. Existing functionality (farmer side)

- Opens straight to advice; works as a guest; phone + PIN account optional (saves records, reports).
- **Today**: pick crop, district, variety, unit → today's price (in kg, quintal, tonne, bag/crate/box of a typed weight,
  count units where valid), how it moved, why it moved, sell-or-store advice with storage loss, rent and weather,
  next few weeks forecast (where tested good), best mandi after transport, price alerts, ask-a-question box (typed or spoken).
- **Prices**: all mandis today, variety prices, daily chart (compare mandis), district board, history chart (3 months → all
  years, custom months, last year, MSP line).
- **Calculator**: bags/crates with gross/tare, quality cut, costs, commission, mandi fee → net money.
- **Report**: tell a price, a storage rent, a bag size; record lot quality (with MSP limit check for paddy).
- **Records, Profile, Admin** (approvals, suspicious prices, varieties, change history, users).
- Telugu and English everywhere; switching keeps every selection.

---

## 4. Data freshness: dynamic, static, outdated

| Data | Kind | Current freshness | Needed | Verdict |
|---|---|---|---|---|
| Mandi prices | Dynamic | Same day (latest 18 Dec 2026, 1,187 records in 3 days) | Same day | ✅ Good |
| Weather now / 16-day forecast | Dynamic | Minutes (app) / daily (build) | Daily | ✅ Good |
| Model retraining | Dynamic | Daily | Weekly is enough; daily is fine | ✅ Good |
| Price history 2005–Apr 2026 | Static | Frozen 20 Apr 2026 (live weeks appended) | — | ✅ OK, but live weeks live only in Supabase: **add a weekly snapshot to the repo/storage** so history cannot be lost |
| Weather normals 2015–2024 | Static | Built Dec 2026 | Yearly | ⚠️ Add 2025 each January |
| MSP | Static, by hand | Kharif 2026-27, Rabi 2027-28 | Twice a year | ⚠️ Manual; health check warns |
| Storage loss studies | Static | 2015 / 2022 studies | Rare | ⚠️ Old; farmer-told rents help |
| Variety catalogue | Semi-static (admin) | 147 varieties; 75 % of records match a named variety, 25 % are "Other/Local" | Monthly review | ⚠️ 70 of 210 variety spellings not yet mapped |
| Quality limits | Static, by hand | Paddy only, specs to KMS 2024-25 | Each season | ⚠️ Add 2026-27 values and other crops |
| **Market arrivals** | Missing | — | Daily | ❌ Feed has no arrivals |
| Government policy, trade, news, disasters, world prices, fx, fuel, production | Missing | — | Daily–monthly | ❌ See registry, sections 2 and 6 |

---

## 5. Coverage gaps

**Commodities.** (Before 18 Dec 2026; see section 11 for the catalogue now.) 49 crops are mapped from 59 Agmarknet commodities seen in Andhra (Fish, Prawn, Ghee, Wood and dals are
intentionally left out: not farm crops or processed). In the app: 45 crops — 21 with full advice, 10 "less sure",
14 prices only (too few recent district prices). Gaps: Telangana (not collected), flowers and most fruits beyond those
reported in Andhra, sugarcane (sold to mills at FRP, not in mandis).

**Varieties.** 147 catalogue varieties across 26 crops. 210 distinct variety spellings in the feed: 140 mapped,
the rest are mostly "Other"/"Local"/crop-name spellings (counted as "variety not named") plus some real varieties to add.
Per-variety history starts Apr 2026 only, so variety-level forecasts are not yet possible honestly.

**Units.** Feeds report ₹/quintal only. Bag/crate/box sizes come only from farmers (none reported yet).

---

## 6. Proposed data sources (priority order)

Details, licences and status in `DATA_SOURCE_REGISTRY.md`.

1. **Arrivals** (Agmarknet 2.0): request API / data.gov.in resource. Biggest missing price driver.
2. **Official disaster and weather alerts** (NDMA SACHET CAP RSS): cyclones, floods, heavy rain for Andhra districts.
3. **Price-history snapshot**: weekly export of `mandi_prices` (protects history; not a new source).
4. **World prices + ₹/US$** (World Bank Pink Sheet monthly + ECB/RBI rate): edible oils, cotton, sugar, rice.
5. **Policy events** (DGFT notifications, PIB releases): admin-tagged events table (crop, date, type, link).
6. **Production estimates** (UPAg releases): by hand per release.
7. **Diesel price** (PPAC): by hand when it changes.
8. **Telangana prices**: same feeds, if the app expands.

Not planned: commercial/political news (copyright, unreliable as price signal), NCDEX (paid), APEDA (too coarse),
IMD API (needs whitelisted fixed IP).

---

## 7. ML architecture

**Today**
- Weekly district price panel; target = log price change at 4/8/12 weeks (main) and 1/2/4 weeks (short).
- HistGradientBoosting quantile models (10/50/90 %); features: price vs 1-year median, week of year, district
  (main); + recent moves, volatility, rest-of-Andhra (short).
- Walk-forward split by a per-crop cut week; scored against "no change" and the seasonal guess; crops that do not beat
  them are marked "less sure" or hidden. Compared with XGBoost, LightGBM, CatBoost, Random Forest, SARIMAX (MODELS.md):
  current model kept.
- Exact export to JSON trees → inference on the phone.

**Planned (background only; enters the app only if it wins on unseen weeks)**
1. **Feature store table** in Supabase (`features_weekly`: crop, district, week, feature, value, source, as_of) so every
   external signal is stored with the date it was *known* (no look-ahead).
2. Add features one at a time, each tested on unseen weeks: arrivals (when available), rain anomaly vs normal,
   official alerts count, world price change (for oil/cotton/sugar/rice), policy-event flags, production estimate change.
3. **Model registry**: each daily run writes a row (`model_runs`: date, crop, horizon, features, test scores, chosen) so
   drift and regressions are visible to admins; automatic rollback to the previous day's model if a score drops sharply.
4. Variety-level models once a variety has ≥ 2 years of weekly prices.
5. Keep the farmer output unchanged in shape: a price range, a chance it rises, a short reason.

---

## 8. Implementation roadmap

| Phase | Work | Farmer sees | Depends on |
|---|---|---|---|
| **A. Foundations** (next) | Weekly history snapshot; `model_runs` registry with daily scores; extend health check (each live source's age); tests for the pipeline in CI | Nothing new | — |
| **B. Alerts and weather risk** | NDMA CAP ingest (pg_cron + pg_net, filtered to Andhra) → `official_alerts` table → one line on Today when an alert covers the district; rain-anomaly feature tested in models | "Cyclone warning for your district till Friday" (TE/EN) | — |
| **C. Policy and events** | `market_events` table (admin-entered DGFT/PIB/MSP events with link); PIB RSS titles queued for admin tagging | One line under "why did the price change" when an event matches the crop | Admin time |
| **D. World prices** | Monthly Pink Sheet + daily fx → `world_prices`; tested as features for edible oils, cotton, sugar, rice | Better forecasts only if tests pass | — |
| **E. Arrivals** | Ingest arrivals when access is granted; add arrivals features and "more/less crop coming" line | "Less crop arriving this week" | Agmarknet access |
| **F. Varieties** | Map remaining spellings; monthly admin review list of unmapped names; variety models when history allows | More named varieties | Time / data |
| **G. Production & costs** | UPAg estimates, diesel price, by hand into small tables; tested as features | — | Releases |
| **H. Telangana** (optional) | Same feeds with state filter, Telangana districts, Telugu names | Telangana farmers can use it | Decision |

Each phase: baseline tests first → build → all tests again → publish → update this file and the registry.

---

## 9. Testing requirements

**Baseline (18 Dec 2026, live site, before any change in this plan):**

| Suite | Result |
|---|---|
| Unit tests (Vitest: units, conversions, forecasts = Python, storage, varieties, market, ask, transliteration) | 44 / 44 (46 after the variety work) |
| Type check (tsc) | Pass |
| Pipeline export check (phone trees = scikit-learn) | Exact (0 difference), runs in every build |
| Browser tests (`tests/e2e`, 17 files, English + Telugu, 360 px phone) | 248 / 248 checks |
| Layout audit (all screens, both languages, phone + desktop widths) | 0 issues |

Run everything with `tests/run_baseline.sh` (live site) or `tests/run_baseline.sh http://localhost:4173/` (local build).

**For every new source or feature**
- Unit tests for parsing and unit handling (including "missing data shows as not available").
- A freshness check in `health_check.py`.
- For model features: a walk-forward test on unseen weeks, recorded in `model_runs` and MODELS.md; adopted only if
  it beats the current model.
- Browser test of the one farmer-facing line in English and Telugu, with the overlap audit.
- No test writes to the production database (use mocked sessions/routes).

---

## 11. Catalogue, price availability and forecast availability (added 18 Dec 2026)

**Problem found:** the nightly build dropped every crop with no mandi report since April 2026 (101 of 146 known
commodities), and varieties appeared only if a mandi named them in the last 45 days or they were in a hand list of 147.

**Now three separate things:**

| | Decided by | A variety/commodity with little data |
|---|---|---|
| **Catalogue** (can be found, searched, chosen) | `catalogue_commodities`, `crop_varieties` | always listed |
| **Price availability** | live feed, archive, neighbouring states | shows the best kind of price it has, labelled |
| **Forecast availability** | weeks of history, model tests | uses the crop's forecast, or none |

**Catalogue (database-driven).**
- 146 commodities in 13 categories (cereals, pulses, oilseeds, spices, fibre, sugar, plantation, roots, vegetables,
  fruits, flowers, medicinal, other): Telugu and English names, botanical name, raw or processed (and what it is made
  from: paddy → rice, groundnut → kernels, coconut → copra, pulses → dals, cotton → lint …), units, Agmarknet spellings.
  New commodities need no app change: add a row (or let discovery find it) and the nightly build includes it.
- Varieties: 147 hand-checked + 595 named by Andhra mandis in 2001–2026 (status "reported", marked for Telugu review)
  + 43 officially released varieties from the AP State Seeds Development Corporation (code, year, duration, grain type).
  Columns: code, developed by, release year, region, grain type, notes, source, review flag.

**Kinds of price (never mixed).** On Today the variety line and the price card say which one is shown:
1. this variety, your district (today / latest report);
2. this variety, other Andhra mandis;
3. last price of this variety (any date, from the archive or the live feed, with the date);
4. this variety, other state (Telangana, Karnataka, Tamil Nadu, Odisha, Chhattisgarh; last 30 days);
5. general crop price (all varieties) — used for advice, always said so;
6. no price yet.
Model estimates of a variety's price are not shown (no tested variety model yet).

**Automatic recovery (`private.recover_gaps`, daily 20:15 IST, then `refresh_coverage`).**
1. Detect: every active catalogue variety without an Andhra report in the last 7 days.
2. Spellings: a feed name that differs from a catalogue spelling only by spaces, dots, dashes or "No." becomes its alias.
3. New names: Andhra variety names the catalogue cannot place become catalogue varieties ("discovered", for review).
4. Late reports: days of the last 14 with under half the usual records are fetched again.
5. Archive: last Andhra price and date (2001–2026).
6. Neighbouring states: latest price of the same variety (labelled other state).
7. Result per variety in `recovery_state` (current / last price only / nearby state price / not found), retried daily.
Discovery (`catalogue-discover`, 19:45 IST) reads the all-India feed for unknown commodities and varieties.

**Coverage matrix.** `variety_coverage` (crop × variety × district × mandi: price this week, reports, weeks, first and
last date, last price, sources, completeness) and `variety_coverage_summary` (one row per variety with forecast
eligibility and recovery status). Admin → Coverage shows it, drills down to mandis, downloads CSV, and lists new names.

**Farmer UI.** Crop ▼ then Variety ▼ (one line). The variety list: search (English, Telugu, Telugu in English letters),
"I don't know my variety", favourites ★, chosen recently, then every variety with its kind of price. The Prices tab keeps
the side-by-side variety comparison. Crops with no recent report show their last reported prices per district, dated,
"not today's price".

**Still to do here**
- Load the rest of the catalogue data (`supabase/catalogue_rest.sql`: archive rows 6,001–9,003, week counts, district
  names) and the official varieties (`supabase/catalogue_official.sql`). Loading through a temporary loader was stopped by
  a safety check; it needs the owner's go-ahead to apply through the Supabase connection (or paste into the SQL editor).
- Telugu names for the 595 reported varieties (now shown with the mandi's English name).
- Variety-level forecasts for varieties with enough history (eligibility is computed; no model yet).
- ANGRAU and Dr YSRHU variety booklets into the catalogue.

---

## 12. Measurement system (added 18 Dec 2026)
**One engine:** `web/src/lib/units.ts`. Every screen (Today, Prices, short forecast, best mandi, alerts, calculator, Ask)
converts through `convertPrice` from the stored Rs per quintal, so a change of display unit never changes a % move,
a forecast or an alert threshold (alerts store Rs per quintal plus the unit for display).
- Units: weight (g, kg, quintal, tonne), packages (bag, sack, gunny bag, crate, box, carton, basket, bale, custom: need a
  net weight; presets 20, 25, 30, 40, 45, 50, 60, 65, 70, 75, 80, 90, 100 kg or any typed weight), count (piece, dozen,
  hundred, thousand), own (bunch, bundle, lot: compare only with themselves), volume (litre, ml: never kg).
- Net weight: gross − empty package − per-bag cut (`packageNet`); mixed lots + loose kg (`totalKg`); quality cut taken off
  the weight once (`earnings`). Bad inputs raise errors; the calculator then names the problem instead of a total.
- Location rules: `public.unit_rules` (crop, variety, stage, state, district, market, unit, net kg / pieces, basis,
  source, link, valid_from, valid_to, verified) with change history. Most specific valid rule wins: market > district >
  state, variety > crop, newest (`unit_rule_for` in SQL = `pickRule` in TS, both tested). Rules are ended, not deleted.
  Farmer preference (`sel.units` per crop, on the phone) decides what is shown; a rule only pre-fills the weight.
- Original vs normalised: `mandi_prices.price_unit` + `mandi_prices_clean.price_per_kg`; `mandi_weekly` (model input)
  reads the clean view.
- Unit-change monitor: `public.unit_shift_guess` (= `unitShiftGuess` in TS), `private.check_unit_shifts` daily 14:20 UTC,
  table `unit_anomalies` (open / unit_change / genuine), Admin → Units, health-check warning while any is open.
- Farmer UI: Crop ▼ / Variety ▼ / "80 kg bag ▼ ₹1,944" in the inputs card; the price card shows the price in that unit and
  a folded "How is this worked out?" with the steps and where the package weight came from.
- Not done: count-unit crops (coconut per 1000 nuts) stay "unverified" until a source states the unit Agmarknet uses
  for them; no litre-priced crop exists in the feeds yet.

## 13. Master data, independent of prices (added 18 Dec 2026, Part 3.5A)
Full audit: `AGRICULTURAL_MASTER_DATA_AUDIT.md`.
- **Geography:** `geo_districts` (28, LGD), `geo_mandals` (688, current + pre-2022 district), `geo_district_aliases`,
  view `geo_district_lineage` (old → new counted in mandals). Source files in `data/master/`.
- **Markets:** `market_committees` (department list), `markets` (every Agmarknet market name grouped into places;
  placed by Agmarknet's current district and/or LGD mandal; confidence kept), `market_aliases` (source name → market;
  name|district for names used twice), `market_commodity_history` (archive), `market_commodities` (refreshed daily).
- **Generation:** `pipeline/master_data.py` → `web/public/data/master.json` (app, offline) + `master_full.json`
  (database import via `private.master_import_queue/process`, weekly) + `supabase/master_data.sql`.
- **Sync:** `private.master_sync()` daily 14:35 UTC: unknown market / district names and district conflicts →
  `master_review` (Admin → Districts & mandis); refreshes `market_commodities`.
- **App:** `lib/geo.ts`, `components/PlacePicker.tsx`. Today: District ▼, Mandi ▼, Crop, Variety ▼, Unit ▼ (location-first;
  every field independent and remembered, so crop-first works the same). Prices: District ▼. Price: chosen mandi → current
  district → older area (labelled). No local price: nearby / last here / notify (on the phone).
- **Models:** stay on the 13 older districts; the app picks the older area by mandal membership and says when it is wider.
  Pipeline places live records by market → mandal → pre-2022 district first.

## 14. Providers, history and price discovery (added 18 Dec 2026, Part 3.5B)

Data layers:

1. **Raw:** `private.source_records` (live records as received, 400 days) and every original field in `mandi_prices`.
2. **Normalised:** `mandi_prices` + `mandi_prices_clean` (units) + `mandi_prices_geo` (market id, current district). Each row carries provider, resource, revision, first_seen (+ basis), price_category and validation.
3. **Verified for farmers:** `crop_quotes()` and `price_discovery()` (levels A–I, each labelled).
4. **References:** `reference_prices` (neighbouring states, 60 days) and `price_history_summary` (archive, 12,045 rows).
5. **ML features:** `mandi_weekly` after the archive end (unchanged); `price_history_summary` / `variety_coverage` give variety-level counts.
6. **Forecasts:** unchanged (`web/public/data`), never mixed with quotes.

Adding a provider means:
- a row in `price_providers`;
- a queue function (`private.queue_*`);
- an ingest function;
- one branch in `process_responses`.

The app needs no change, because it reads `crop_quotes()` and `price_discovery()`.

Checklist for this phase:
- [x] registry;
- [x] catalogue adapter;
- [x] backfill machinery;
- [x] archive import;
- [x] discovery;
- [x] paging fixes;
- [x] identity tables;
- [x] e-NAM flags;
- [x] contribution schema;
- [ ] verified coordinates;
- [ ] receipt upload / OCR;
- [ ] a second independent price provider (blocked: credentials / agreements).
## 17. Forecasting for every crop (added 19 Dec 2026, Prompt 1)
- Hierarchy shown to a farmer: own crop model (4/8/12 weeks, existing) → shared model at the farmer's older district →
  Andhra → neighbouring state (Telangana, Karnataka, Tamil Nadu, Odisha, Chhattisgarh, Maharashtra) → all-India →
  any other tested state → no number (break-even and what-if only). Each shown geography must pass on its own test rows;
  a state with one market or < 8 price days in 60 is not used.
- Not built (needs more rows): exact mandi + variety level; arrivals feature (not in the data).
- Daily: retrain, compare with yesterday's model (keep the better), re-test eligibility, publish, log predictions.

## 16. Quantity and units (added 19 Dec 2026, Part 3.5C.1)
- Two separate choices: price display unit (`selection.units`) and quantity unit (`selection.qtyBy`, `selection.packKg`).
- All quantity maths goes through `web/src/lib/quantity.ts`; screens never multiply by a quantity unit themselves.
  Canonical: grams (weight), pieces (count), ml (volume); money via `valueRs` (exact paise).
- No package or count becomes weight without a weight per unit; unknown → no money figure, a plain request instead.
- Weather location = the farmer's district; forecast area = the crop's older-district area; quote market = the market
  of the price shown; all three are shown apart under "Where these numbers come from".
- Checklist: [x] engine + tests · [x] selector · [x] all totals · [x] saved entry · [x] weather place · [x] heading by date.

## 15. Private sources (added 19 Dec 2026, Part 3.5C)
- Private / non-government prices go only to `market_observations_private` (admin-only) with a price category, the
  source's date, original unit, evidence and a verification level (unverified → corroborated → verified / rejected).
- They never enter `mandi_prices` and never change a farmer-facing number until the source permits display and the
  row is at least corroborated by an independent source. Redistributors of Agmarknet are not independent.
- Connector pattern: `private.queue_<source>()` → `private.fetch_queue` → `private.process_responses()` →
  `private.ingest_<source>()`, which raises "schema change" instead of guessing. First example: ChilliYard.
- Prices older than 365 days are history: shown folded with their date, never as the current answer.
- Checklist: [x] source directory · [x] observation store · [x] ChilliYard connector (internal) · [x] stale-history fix ·
  [ ] permission from any private source · [ ] Admin list of private observations · [ ] receipt-based farmer reports.

## 10. Progress checklist

**Done (before this plan)**
- [x] Live Agmarknet prices twice daily, late-report catch-up, health check
- [x] Daily retraining, tiering, exact phone export, short forecasts with SHAP
- [x] Varieties, grades, units, calculator, best mandi, alerts, quality checks, admin tools, Telugu/English
- [x] Model comparison (MODELS.md), data source review

**This phase (audit)**
- [x] Audit of frontend, backend, database, jobs, pipeline, data freshness, coverage
- [x] `DEVELOPMENT_PLAN.md` (this file) and `DATA_SOURCE_REGISTRY.md`
- [x] Browser tests moved into the repo (`tests/e2e`) with `tests/run_baseline.sh`
- [x] Baseline recorded (section 9)

**Variety coverage (18 Dec 2026)**
- [x] Catalogue tables (commodities, extended varieties, archive, coverage, recovery, discoveries, neighbour-state prices)
- [x] 146 commodities; build keeps every commodity (last reported prices when none is recent)
- [x] 595 mandi-reported varieties added; 43 official varieties prepared
- [x] Price kinds kept apart in the app (exact / other Andhra / last / other state / general / none)
- [x] Variety selector: search, favourites, recent, "I don't know my variety"
- [x] Daily discovery and recovery jobs scheduled; admin Coverage tab with CSV
- [ ] Finish loading catalogue data (needs owner's go-ahead) and official varieties
- [ ] Telugu names for reported varieties; variety-level forecasts where eligible

**Engineering protocol (18 Dec 2026)**
- [x] `CLAUDE.md`, `IMPLEMENTATION_STATUS.md`, `KNOWN_ISSUES.md`, `TESTING_REPORT.md`, `ML_VALIDATION_REPORT.md` created
- [ ] Verify the first discovery / recovery / coverage runs (after 20:15 IST 18 Dec 2026)

**Measurement system (section 12)**
- [x] Central engine: weight, package (presets + custom), count, own, volume units; gross/tare/cut; original vs per kg
- [x] `unit_rules` with sources and dates; 4 sourced tomato rules; Admin → Units (add, verify, end)
- [x] `price_unit` on every quote; `mandi_prices_clean`; `mandi_weekly` and the app read clean prices
- [x] Unit-change monitor (daily job, 8 quotes kept out, admin review, health-check warning)
- [x] Compact unit selector (Crop / Variety / Unit), per-crop memory, "How is this worked out?"
- [x] Verification pass (18 Dec): 74 unit tests, 132-check browser verification, DB, integration, offline, 6 widths; 8 bugs fixed
- [ ] Admin review of the 8 open flags; re-verify the source of the paddy 80 kg hint
- [ ] Use crop stage in the rule look-up once the app asks for it (or drop the column)
- [ ] Check the first scheduled `unit-shift-check` run (19:50 IST)

**Master data (section 13, Part 3.5A)**
- [x] Root-cause audit with numbers (AGRICULTURAL_MASTER_DATA_AUDIT.md)
- [x] 28 districts, 688 mandals, lineage from LGD; district spellings
- [x] Market directory from department committee list + every Agmarknet market name; source-name mapping
- [x] Market × commodity relations (history + daily refresh); review queue; daily sync; weekly import
- [x] Variety labels classified; market classes folded out of the variety list
- [x] Today / Prices / profile use the masters; district kept on crop change; mandi selector; no-local-price options
- [x] Live rows paged past the 1,000-row API limit; model mapping fixed (Polavaram, Annamayya)
- [ ] Official yard list (324), e-NAM flags, coordinates, addresses (sources blocked)
- [ ] Review queue: 14 markets, 1 committee, 323 variety labels; Telugu district names check
- [ ] District-level (28) models when history allows
- [ ] More package rules per market (needs sourced sizes: market notices or farmers' approved reports)

**Next**
- [ ] A1 Weekly history snapshot of `mandi_prices`
- [ ] A2 `model_runs` registry + rollback rule
- [ ] A3 Health check: age of every live source
- [ ] A4 Run browser tests in CI after deploy
- [ ] B1 NDMA CAP alerts ingest + one line on Today
- [ ] B2 Rain-anomaly feature test
- [ ] C1 `market_events` table + admin screen
- [ ] D1 World prices + fx, feature tests
- [ ] E1 Request Agmarknet 2.0 arrivals access
- [ ] F1 Map remaining variety spellings
- [ ] Paddy quality limits for KMS 2026-27; limits for other MSP crops

### Prompt 2 checklist (19 Dec 2026)
- [x] commodity review queue, crop forms, BPT key · [x] variety label classification · [x] price source selection
- [x] contributors / buyer offers / receipts / admin network tab · [x] method selection, baseline, shadow, daily coverage
- [~] market coordinates: 214 of 272 from open sources (24 Dec 2026), admin confirmation open · [ ] Telegram / WhatsApp / YouTube (BLOCKED) · [ ] OCR
Next phase (Prompt 3) can proceed when asked.

### Five-user review checklist (24 Dec 2026)
- [x] money-critical 1-7 · [~] 8 distances (58 mandis on district centres)
- [x] farmer screens 9-31 (25: no variety photos)
- [~] Telugu 32-33 (107 manual names to check, 13 English; 595 variety names) · [x] 34-39
- [x] mill 40-50 · [x] trader 51-58 · [x] buyer 60-64 · [ ] 59 marketplace (BLOCKED, owner decision)
- [x] FPO 65-71 · [x] questions 72-75 · [x] 77-78 · [~] 76 (web push only; WhatsApp/SMS paid) · [ ] 79 SMS codes (BLOCKED, paid)
Detail: `USER_REVIEW_FIXES.md`.
