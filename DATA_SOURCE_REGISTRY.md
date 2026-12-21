# Data source registry

Every external source the app uses or could use, with what it covers, how often it changes, licence, credentials,
reliability and status. **Update this file whenever a source is added, changes or breaks.**
Last full review: **18 Dec 2026** (variety-coverage review added the same day).

Status values: **Live** (in production, refreshed automatically) · **Static** (in production, updated by hand) ·
**Planned** (checked, worth adding, not built) · **Blocked** (checked; needs something we do not have) ·
**Rejected** (checked; not useful or not allowed).

Verification rule (CLAUDE.md §6): "Live" means the newest *observation date* was checked, not just that the API
answered. Last check 18 Dec 2026: Agmarknet latest arrival date 18 Dec 2026, 0 fetch errors in 24 h. Rows 9a and the
coverage jobs have not run yet (KNOWN_ISSUES #2).

Reliability: how dependable the source has been *for this app* (High = no failures seen; Medium = occasional gaps or
format changes; Low = frequent problems; Unknown = not used yet).

## 1. In use

| # | Source | What the app takes | Coverage | Publishes | App refresh | Licence | Credentials | Reliability | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **Agmarknet via data.gov.in**, resource `9ef84268-d588-465a-a308-a864a43d0070` (today's prices) | Min / max / modal price per mandi, commodity, variety, grade, date (₹/quintal) | Andhra Pradesh: 224 mandis, 59 commodities (49 crops in the app), 154 variety names seen | Daily (mandis report through the day) | 13:00 and 19:00 IST (`mandi-current-1/2`, pg_cron) | Government Open Data Licence – India | Free API key, stored only in Supabase `private.config` | High (0 fetch errors in the last 24 h on 18 Dec 2026; 184–205 mandis a weekday) | **Live** |
| 2 | **Agmarknet via data.gov.in**, resource `35985678-0d79-46b4-9ed6-6f13308a1d24` (variety-wise, past days) | Same fields, for days already past (catches late reports) | Same | Daily | 07:00 IST for the last 3 days (`mandi-recent`), backfill every 2 min (`mandi-backfill`) | GODL-India | Same key | High | **Live** |
| 3 | **Agmarknet history** (project dataset, 2001–Apr 2026, 1.86 M Andhra records) | Weekly district price panel for model training | 13 old districts, 25 + 20 crops | — (one-off extract) | Never (frozen 20 Apr 2026; live data appended weekly in the build) | GODL-India | — | High | **Static** |
| 4 | **Open-Meteo forecast API** | 16-day daily forecast for 13 district centres (rain, temperature, humidity) | Andhra Pradesh | Hourly model runs | Daily in the 20:30 IST build; the app also fetches "now" itself (cached 15 min) | CC BY 4.0, free for non-commercial use | None | High (429 "too many requests" seen only under heavy testing; handled with cache + back-off) | **Live** |
| 5 | **Open-Meteo archive API** | 2015–2024 daily weather → normals per district and day of year | 13 districts | — | One-off (`data/weather_normals.json`) | CC BY 4.0 | None | High | **Static** |
| 6 | **MSP** (CACP recommendation → Cabinet decision, PIB; DES statement) | MSP per crop and marketing season | All MSP crops | Twice a year (kharif May–Jun, rabi Sep–Oct) | By hand in `pipeline/msp.py`; health check warns 30 days before a season runs out | Government publication | None | High | **Static** |
| 7 | **Storage losses and rents**: CIPHET 2015, NABCONS 2022, CWC / APSWC tariffs | Per-crop monthly storage loss %, warehouse rent | 45 crops | Rarely | By hand (`pipeline/storage_science.py`) | Published reports | None | Medium (studies are old; farmers' own rents now override) | **Static** |
| 8 | **Uniform specifications of paddy** (Dept of Food & Public Distribution) | MSP purchase quality limits (moisture 17 % etc.) | Paddy | Each kharif season | By hand (`quality_specs` table, admin-editable, with source) | Government publication | None | High | **Static** |
| 9a | **Agmarknet all-India "today's prices"** (resource 1, no state filter, 8 pages of 5,000) | (a) commodity and variety names the catalogue does not know → `discovered_names`; (b) prices of the same crops in Telangana, Karnataka, Tamil Nadu, Odisha, Chhattisgarh → `reference_prices` (kept 60 days, always labelled "other state") | All India | Daily | 19:45 IST (`catalogue-discover`, pg_cron) | GODL-India | Same key | Unknown (new 18 Dec 2026) | **Live** |
| 9b | **Agmarknet Andhra archive as a variety source** (`data/andhra_all_years_raw.parquet`) | 939 crop + variety names, observations per district and mandi, first/last date, last price, weeks of history → `variety_archive`, `variety_archive_weeks`, catalogue varieties | Andhra 2001–Apr 2026, 103 commodities | — | Built by `pipeline/catalogue.py` | GODL-India | — | High | **Static** (loading partly done, see DEVELOPMENT_PLAN §11) |
| 9c | **AP State Seeds Development Corporation variety list** (apseeds.ap.gov.in, Production page) | 43 officially released varieties (paddy, pulses, groundnut, millets): code, common name, release year, duration, grain type | Andhra | When the corporation updates it | By hand (`pipeline/official_varieties.py`) | Government publication | None | High | **Static** (waiting to be loaded) |
| 9d | **Published package sizes** (table `unit_rules`): FreshPlaza (from Deccan Chronicle) and the Madanapalli market profile (https://www.freshplaza.com/asia/article/9630014/tomato-farmers-are-experiencing-a-significant-price-increase/) | Tomato: 25 kg crate at Madanapalli; 15 kg box at Madanapalli, Punganur, Palamaner. Each row keeps source, link, place, valid-from / valid-to | 4 market rules | When markets change packing | Read 18 Dec 2026; admins add / end rules in Admin → Units | Press / public market profile | None | Medium: press reports; one also calls the 15 kg pack a crate, so 15 kg is used only for "box" | **In use** as a starting value the farmer can change; never applied silently |
| 9e | **Local Government Directory (LGD)** via the India LGD Index API mirror (india-lgd-index-api.vercel.app, weekly mirror of lgdirectory.gov.in) + LGD sub-district export from before 2022 | 28 districts, 688 mandals with codes; each mandal's pre-2022 district | All AP | LGD monthly; mirror weekly | Read 18 Dec 2026 into `data/master/`; regenerate with `pipeline/master_data.py` | Government data (mirror) | None | High (counts match Wikipedia's gazette-based table) | **In use** (master geography) |
| 9f | **AP Agricultural Marketing Dept AMC list** (republished copy at indiacustomercare.com; department site market.ap.nic.in not reachable) | 191 market committees under the 13 old districts | AP | Occasional | Static copy, 18 Dec 2026 | Government list (copy) | None | Medium: predates Dec 2025 (department states 214) | **In use** (committees) |
| 9 | **Farmers using the app** | Prices they were paid, storage rents, bag sizes, lot quality | Where users are | Any time | Instantly; prices/rents/bag sizes used only after an admin approves | Users' own data (privacy policy) | Phone login | Unknown (no reports yet) | **Live** |

| 9g | **Agmarknet 2.0 public catalogue** (`api.agmarknet.gov.in/v1/daily-price-arrival/filters`) | Official commodities (609), varieties (2,153), grades (17), markets (4,179; 220 in Andhra) | All India | When updated | Weekly, Mon 03:35 IST (`agm2-catalogue`) | Government portal | None | High | **In use** (master data; its price reports need a CAPTCHA token: not used) |
| 9h | **Lok Sabha Unstarred Q.1229 (30 Jul 2024)** | The 33 Andhra e-NAM mandis | Andhra | Each answer | By hand | Government | None | High | **In use** (`markets.enam`) |
| 9i | **OpenStreetMap Nominatim** | Location candidates for yards | World | Continuous | One search a minute until done | ODbL | None (User-Agent) | Medium | **In use** (candidates only; admin verifies) |

| 9j | **ChilliYard** (chilliyard.in) | Daily Guntur chilli trade ranges by seed variety | Guntur | Daily | Once a day, one page | "All rights reserved" | None | Medium | **In use internally** (admin-only; not shown to farmers until permitted) |

| 9k | **Agmarknet all-India history** (data.gov.in 35985678, filters Commodity + State or Arrival_Date) | Per-state daily medians (`public.interstate_daily`) | All India | Backfill, then daily retraining | Paged 5,000 rows | OGDL | API key (server only) | High | **In use** for training and broader outlooks |

Part 3.5C added 11 private / redistributor / news entries (gamanimpex, gunturmirchi, commodityonline, napanta,
kisandeals, bhumiai, indiamart, news_media, bijak, agribazaar, agriwatch): see PRIVATE_AGRICULTURAL_SOURCE_DIRECTORY.md.
Rule 10: a site that republishes Agmarknet is not a second source.

Full benchmark of 25 sources: `DATA_PROVIDER_BENCHMARK.md`. Live registry: table `price_providers`.

## 2. Checked: planned, blocked or rejected

| # | Source | Would give | Access found | Publishes | Licence | Credentials | Decision |
|---|---|---|---|---|---|---|---|
| 10 | **Agmarknet 2.0 portal** (upgraded Nov 2025) | **Arrival quantities** (missing today), more mandis | Web portal and mobile app; no documented public API found yet. The data.gov.in feeds (1, 2) do not carry arrivals | Daily | GODL-India (portal content) | Unknown | **Planned, top priority**: ask DMI/Agmarknet for API access or a data.gov.in arrivals resource; do not scrape against terms |
| 11 | **e-NAM** | Lot-level trades, assayed quality | Only inside the logged-in trading portal | Daily | — | Agreement with SFAC | **Blocked** |
| 12 | **IMD APIs** (district rainfall, warnings, nowcast) | Official warnings, district rainfall | Only from IP addresses whitelisted by IMD on request | Several times a day | Government data | IP whitelist | **Blocked** (GitHub/Supabase have no fixed IP). Revisit if a fixed-IP server is added |
| 13 | **NDMA SACHET CAP alerts** (`sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml`) | Official cyclone, flood, heavy-rain, heat alerts from IMD, CWC and state authorities, by area | Public RSS (CAP XML) | Many times a day | Government alerts | None | **Planned** (high value for "weather risk" in the background; filter to Andhra districts) |
| 14 | **World Bank Pink Sheet** | Monthly world prices: crude oil, edible oils, sugar, rice, cotton, rubber … | Monthly XLS, free | Monthly (first week) | CC BY 4.0 | None | **Planned** (background feature for oilseeds, cotton, sugar, rice; never shown as a mandi price) |
| 15 | **FAOSTAT API** (new developer portal, Apr 2026) | National production, producer prices, trade | Free API | Yearly (some monthly) | CC BY-NC-SA 3.0 IGO | None | **Planned, low priority** (all-India yearly: context only) |
| 16 | **UPAg** (Unified Portal for Agricultural Statistics) | Crop production advance estimates, area, yield, MSP, procurement | Dashboards; no documented public API | Each estimate release (4–5 a year) | Government data | Unknown | **Planned**: production estimates by hand at each release until an API exists |
| 17 | **Exchange rates**: RBI/FBIL reference rate or ECB rates (frankfurter.app) | ₹ per US$ | Free (ECB via frankfurter: no key) | Daily (working days) | ECB: free reuse | None | **Planned** (only together with #14, to turn world prices into ₹) |
| 18 | **Fuel prices** (PPAC, oil company retail prices) | Diesel price (transport cost) | Web pages and PDFs, no API | When changed (rare) | Government / company publication | None | **Planned, by hand** (diesel changes rarely; farmers already type their own vehicle cost) |
| 19 | **DGFT notifications** (export/import policy) | Export bans, duties, minimum export prices | Web listing and PDFs | When issued | Government publication | None | **Planned, by hand / admin**: an admin records relevant notices (crop, date, what changed, link) |
| 20 | **PIB press releases** (Agriculture, Food, Commerce) | Official announcements (MSP, procurement, schemes, trade) | Public RSS feeds | Daily | Government publication | None | **Planned** (titles + links only, for the admin to tag; never shown as advice) |
| 21 | **NCDEX / MCX** | Futures and spot for some crops | Paid data vendors only | Real time | Exchange licence | Paid | **Blocked** (cost); also not a farmer's mandi price |
| 22 | **APEDA Agri Exchange** | Export quantity and value | Web reports (DGCIS data), no API | Monthly / yearly | Government | None | **Rejected for now** (too coarse to move a week's mandi price) |
| 23 | **Commercial news / political news** | Headlines | Publisher sites | Continuous | Copyrighted | Varies | **Rejected**: copyright, and political news is not a reliable price signal; government sources (#19, #20) are used instead |
| 24 | **Telangana mandi prices** (same Agmarknet feeds) | Prices in Telangana mandis | Same API, state filter | Daily | GODL-India | Same key | **Partly live**: collected as labelled "other state" reference prices (row 9a); full Telangana support only if the app is opened there |
| 25 | **ANGRAU crop variety booklets** (angrau.ac.in/downloads/CropVarities/*.pdf) | Released varieties per crop with zone, duration, features | PDFs | When new varieties are released | Government university | None | **Planned**: read per crop into `crop_varieties` (variety facts only, no prices) |
| 26 | **Dr YSR Horticultural University, "Improved Crop Varieties"** | Released horticulture varieties (chilli, mango, banana, cashew …) | PDF book | Occasional | Government university | None | **Planned** (as 25) |
| 27 | **Spices Board / Guntur Mirchi Yard reports** | Chilli prices by variety (Teja, 334, 341 …) | Variety prices appear in trade reports and the press; no open data feed found | Daily (trade) | Varies | — | **Blocked**: no permitted machine-readable source found; Agmarknet already reports chilli varieties for Guntur |
| 28 | **Coconut Development Board / COMA** | Copra and coconut oil prices | Weekly reports; copra spot prices announced by the Cochin Oil Merchants' Association | Weekly | Varies | — | **Planned check** (copra is already in Agmarknet for Andhra) |
| 29 | **FPOs, cooperatives, wholesale market bulletins** | Lot prices by variety | No public machine-readable data found | — | — | — | **Through the app**: farmers' and FPOs' own price reports (row 9), admin-approved |
| 30 | **Commercial data providers** (scraped Agmarknet/e-NAM resellers, trade-data vendors) | Same government data, or paid trade data | Paid APIs | Daily | Commercial licence | Paid | **Rejected**: costs money and mostly resells the government feeds the app already uses |

## 3. Rules for every source

1. Keep the original record (source, fetch time, original unit) next to any cleaned value.
2. Never fill a gap with a made-up number; show "not available" instead.
3. Credentials live only in Supabase `private.config` or GitHub secrets, never in code or this file.
4. A new source is added to the build only after a test that it improves a forecast on unseen data (for model inputs)
   or after an admin check (for facts shown to farmers).
5. Each live source gets a freshness check in `pipeline/health_check.py` (daily, opens a GitHub issue when late).
6. Prices from another state, an older date or the whole crop are never shown as today's price of a variety in Andhra:
   the app labels each kind (exact variety in your district → other Andhra mandis → last price of the variety → other
   state → general crop price → no price).
7. Units (added 18 Dec 2026): every stored quote keeps its original unit (`mandi_prices.price_unit`, Agmarknet = Rs per
   quintal) and price; the per-kg figure is calculated beside it (`mandi_prices_clean.price_per_kg`), never written over it.
   A bag, crate, box or any package converts only with a weight the farmer chose or a sourced rule; count units (piece,
   dozen, hundred, thousand), own units (bunch, bundle, lot) and volume (litre) never become kilograms. Quotes about
   10×, 100× or 1000× away from the same series' recent median are flagged as a reporting-unit change and kept out of
   prices, charts, forecasts and alerts until an admin reviews them (`unit_anomalies`, daily job `unit-shift-check`).
9. Providers (added 18 Dec 2026, 3.5B): a source is "independent" only if it is the origin of its observations. Copies of Agmarknet (UPAg, CEDA, NHB, resellers) never count as extra evidence. Each price keeps its provider and price category (wholesale mandi, retail, Rythu Bazar, procurement, MSP, farmer-reported, model), and categories are never averaged together.
8. Master data (added 18 Dec 2026): districts, mandals, markets, committees, commodities and varieties live in their own
   tables and never come from "who reported a price recently". A missing price never removes a district, mandi, crop or
   variety; it only changes the order and the message. Every market keeps the names each source used.

## Prompt 2 additions
| Source | Channel | Status |
|---|---|---|
| Buyer offers (verified contributors) | app | PARTIAL (built; no offers yet) |
| Farmer receipts | app upload, admin check | PARTIAL |
| Admin CSV import (private observations) | admin | PASS (parser tests) |
| ChilliYard, AP Marketing Dept, AMCs, Agriwatch | enquiry drafts only | NOT STARTED (not sent) |
| Telegram / WhatsApp Business / YouTube | - | BLOCKED |

## Prompt 3: external intelligence (registry lives in public.ext_sources; status per indicator in LIVE_DATA_COVERAGE.csv)
| Source | Access | Data | Verified (19 Dec 2026) |
|---|---|---|---|
| Open-Meteo forecast | database, hourly | current + 16-day daily for 56 places | stored, refreshing |
| Open-Meteo archive (ERA5) | database, backfill + daily roll | daily weather 2016- (2022- for new districts) | stored, backfill running |
| ECB via Frankfurter | database, 6-hourly | INR per USD/EUR/CNY/GBP, 2016- | 11,236 rows |
| UN Comtrade preview | database, daily roll | India monthly exports/imports by HS, value + kg | stored, backfill running |
| FAO Food Price Index | database, daily | 5 indices, 1990- | 2,215 rows (old URL was stale since 2018: replaced) |
| DGFT notices | database, 30 min | notifications/public/trade notices with HS codes | 222 notices |
| data.gov.in APY | database, monthly | district area/production AP + Telangana, 1997-~2015 | stored |
| PIB RSS | database, 30 min | official releases (Hindi feed) | running; agriculture-related kept |
| GDELT | database (429) + daily build | news events | rate-limited from the database |
| MODIS NDVI (ORNL) | database, backfill | 16-day NDVI, cloud-masked | queued |
| World Bank Pink Sheet | daily build | monthly prices incl. fertilisers, energy | 3,984 rows (tested), first build pending |
| USDA PSD bulk | daily build | production/area/yield/stocks/trade | 18,594 rows (tested) |
| python-holidays | daily build | AP + national festivals | 754 dates |
| FRED | daily build | Brent, WTI, gas, USD/INR, CPI | blocked here (403); build to confirm |
| CWC, India-WRIS, CBIC, PPAC, EIA, USDA API | - | - | BLOCKED (PDF only / SSL / key / 403) |
