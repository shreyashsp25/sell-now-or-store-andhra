# Data source registry

Every external source the app uses or could use, with what it covers, how often it changes, licence, credentials,
reliability and status. **Update this file whenever a source is added, changes or breaks.**
Last full review: **18 Dec 2026**.

Status values: **Live** (in production, refreshed automatically) · **Static** (in production, updated by hand) ·
**Planned** (checked, worth adding, not built) · **Blocked** (checked; needs something we do not have) ·
**Rejected** (checked; not useful or not allowed).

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
| 9 | **Farmers using the app** | Prices they were paid, storage rents, bag sizes, lot quality | Where users are | Any time | Instantly; prices/rents/bag sizes used only after an admin approves | Users' own data (privacy policy) | Phone login | Unknown (no reports yet) | **Live** |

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
| 24 | **Telangana mandi prices** (same Agmarknet feeds) | Prices in Telangana mandis | Same API, state filter | Daily | GODL-India | Same key | **Planned** if the app is opened to Telangana (cheap: same pipeline) |

## 3. Rules for every source

1. Keep the original record (source, fetch time, original unit) next to any cleaned value.
2. Never fill a gap with a made-up number; show "not available" instead.
3. Credentials live only in Supabase `private.config` or GitHub secrets, never in code or this file.
4. A new source is added to the build only after a test that it improves a forecast on unseen data (for model inputs)
   or after an admin check (for facts shown to farmers).
5. Each live source gets a freshness check in `pipeline/health_check.py` (daily, opens a GitHub issue when late).
