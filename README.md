# Sell Now or Store? Andhra Pradesh

**Forecasting mandi prices for 25 crops in Andhra Pradesh, and testing in rupees whether a forecast helps a farmer decide when to sell.**

Foundations of Data Science project, Amrita Vishwa Vidyapeetham, Bengaluru
Janani Sree M (BL.SC.U4CSE24227) · Shreyash Shanmukh Piriya (BL.SC.U4CSE24037)

**Team:** Janani Sree M — GitHub [@xjanani1907](https://github.com/xjanani1907), reachjananisree@gmail.com · Shreyash Shanmukh Piriya — GitHub [@shreyashsp25](https://github.com/shreyashsp25), piriyayash@gmail.com

---

## The question

At harvest a farmer can sell at today's mandi price or store the crop and hope the price rises. Most studies stop at
forecast accuracy. This project asks a harder question: **does a forecast actually earn the farmer more money, after
storage losses and costs?**

## Data

- Agmarknet daily mandi prices (data.gov.in, Government Open Data License - India), 2001-2026, all of Andhra Pradesh:
  **1.86 million price records, 13 districts, 204 commodities**
- **25 crops are modelled**: those with at least 12 years of prices, 500+ weeks, 150+ weeks since 2018, and one price
  unit across markets. Banana is left out because markets mix per-bunch and per-quintal prices.

| Group | Crops |
| --- | --- |
| Cereals | Paddy, Rice, Maize, Jowar |
| Pulses | Bengal Gram, Black Gram, Red Gram |
| Oilseeds | Groundnut, Sunflower, Castor Seed |
| Commercial and spices | Cotton, Turmeric, Dry Chillies, Ajwain, Jaggery |
| Bulbs and tubers | Onion, Potato |
| Vegetables and fruit (perishable) | Tomato, Brinjal, Green Chilli, Cabbage, Ridge Gourd, Cluster Beans, Lemon, Lime |

**Important property of the data:** Andhra Pradesh reported about 128,000 prices a year to Agmarknet until 2017 and
about 16,000 a year after. Models learn mainly from the well-reported years and are tested on the later years.

## What we did

| Step | Notebook | Main methods |
| --- | --- | --- |
| 1. Overview | `01_overview_and_crop_selection` | Data quality, crop selection rules, unit-consistency check |
| 2. Cleaning | `02_cleaning_missing_outliers` | Per-kg entries, variety check, cause-based outlier rule, weekly panel, comparison of 5 filling methods |
| 3. EDA and tests | `03_eda_statistics_hypothesis_tests` | Seasonal index, CDVI, storage gains with cluster bootstrap, sampling (random vs stratified vs systematic), 89 hypothesis tests with Holm correction |
| 4. Features and PCA | `04_features_and_pca` | 31 features, per-crop chronological 70/30 split with 12-week purge, PCA per crop (RQ2) |
| 5. Forecasting | `05_forecasting_models` | Ridge, Random Forest, Gradient Boosting, **LightGBM, XGBoost**, ensemble; time-series CV; selection among models **and** baselines; conformal 80% intervals |
| 6. Simulation | `06_sell_or_store_simulation` | 17 storable crops, real harvest-time decisions, 8 decision rules, season bootstrap, 2,000 Monte Carlo cost scenarios per crop |

## Key results

- **Seasonality (H1):** 22 of 25 crops have a significant seasonal price pattern; tomato's dearest month is about 3
  times its cheapest, paddy's only 5% higher. For 23 of 25 crops the usual cheapest month holds in under half the years.
- **Storing 3 months (H2):** reliably raised the price only for onion (median +88%, 13 of 13 years), Bengal gram and
  ajwain. Paddy, maize and groundnut looked significant across market-years but not with one value per year
  (pseudo-replication).
- **Forecasting (RQ3):** the chosen forecast beat the seasonal average for **22 of 25 crops**. Machine learning wins
  for volatile crops (tomato 25% less error, lime 17%, cabbage 10%). For stable crops (paddy, maize, pulses, cotton),
  **"no change" forecasts best** and was chosen by cross-validation. Conformal 80% ranges hold the real outcome 80% of
  the time.
- **Decisions (RQ4):** storing by habit lost money for 12 of 17 storable crops. Following the forecast earned about
  **Rs 383 per quintal** more than selling at harvest for onion. For pulses and groundnut, the ML model earned
  **Rs 37-151 per quintal** even though it was not the most accurate forecast: **accuracy is not the same as value**.

## The farmer app: Mandi Desk AP

One app, on every device (GitHub → Releases has all the files, with install steps):

| Device | How |
|---|---|
| Android | `MandiDeskAP.apk` (direct install) · `MandiDeskAP-play-store.aab` for Google Play ([PLAY_STORE.md](PLAY_STORE.md)) |
| Windows | `MandiDeskAP-windows-setup.exe` (installer, works offline) |
| Mac | `MandiDeskAP-mac.dmg` (Apple Silicon and Intel, works offline) |
| iPhone / iPad | Web app in Safari → *Add to Home Screen* (the app shows how); native app and App Store: [IOS.md](IOS.md) |
| Any browser | **https://shreyashsp25.github.io/sell-now-or-store-andhra/** |

The Windows and Mac apps (`web/desktop/`, Electron) and the Android and iOS apps (`web/android/`, `web/ios/`, Capacitor)
all run the same tested web app from inside the package, with the same accounts and live prices.

Made for Andhra Pradesh farmers: **every word in Telugu or English** (chosen on the first screen), login with **mobile number + 6-digit PIN**
(no email, no SMS cost), crops picked by picture, quantity with big − / + buttons, and **one clear answer** ("ఇప్పుడే అమ్మండి" /
"8 వారాలు నిల్వ చేయండి") with the extra money and the chance it pays, which can be **read aloud**. The mandi look of the research
dashboard is kept: painted signboard, LED price board, chalkboard, tarazu, jute sacks, patti and khata.

**Every crop sold in Andhra mandis.** [`pipeline/produce.py`](pipeline/produce.py) lists 91 crops (names, Telugu, group,
picture). Each day the pipeline decides from the data how each crop is shown, so a farmer never gets advice the data cannot back:

| Tier | Crops (Dec 2026) | What the farmer sees |
|---|---|---|
| Full advice | the 25 research crops | Sell-or-store advice from a forecast tested on years it never saw |
| Advice, "less sure" | Cashew, Tamarind, Bajra, Groundnut kernels, Cauliflower, Papaya | Same advice with a note: few recent prices (long history, gap after 2018). Only if the forecast beats the seasonal guess on unseen years |
| Prices only | Banana, Mango, Sweet lime, Green gram, Ragi, Sesame, Coconut, Red chilli, … | Latest price at every mandi (highest first), no advice |

A crop appears as soon as a mandi reports it (prices only), and moves up when it has enough prices and passes the test.
Crops beyond the 25 are cleaned by [`pipeline/extra_crops.py`](pipeline/extra_crops.py), which repeats Notebooks 2–4 step
by step (checked: it reproduces the notebooks' weekly panel, monthly table and cut weeks exactly for the 25 crops).
Districts are offered only if their last price is under 2 years old.

**Safer advice.** The app advises storing only when the expected gain is at least 1% of the crop's value **and** storing
pays in at least 6 of 10 cases. Tested on years the model never saw (all storable crops): the same average gain as
"store whenever the expected gain is positive" (+0.37% vs +0.39% of value), but farmers lose money in **5.5% of cases instead
of 14.2%**, and the worst 5% of outcomes halve (−3.3% vs −7.4%). The test reruns every day; where following the advice still
lost money on average (now: black gram, red gram, cotton, jowar, castor, groundnut kernels) the app advises selling and says why.
A forecast with recent price momentum was also tried: 0.6% lower error on average, too small to be worth it, so not used.

**Beyond the forecast.** The farmer also sees: the government **MSP** for the crop and season (and, when the mandi pays less,
where to sell at MSP: Rythu Seva Kendram; paddy helpline 1967) from [`pipeline/msp.py`](pipeline/msp.py); a **better-paying
mandi** in their district this week; and **"When do you need the money?"** (this week / 1 / 2 / 3 months), which limits how
long the advice may store. Approved farmer price reports are added to the model data, so farmers fill mandis and weeks
the government feed misses. (The 2018–2025 thinning of Agmarknet reporting is in the government's own records: the
data.gov.in history API returns exactly the same counts as our data, so it cannot be filled from there.)

**For farmers who read little:** 🔊 on the price, advice, MSP and prices-only screens (if the phone has no Telugu voice,
the button explains how to install it and, in the Android app, opens the install screen); "Forgot PIN?" shows big **Call**
and **WhatsApp** buttons to the helper number an admin sets (Admin → Help for farmers), with the farmer's mobile number
already in the WhatsApp message; a better-paying mandi is shown only for a clear gap (2% and ₹50/q) with the total for
the farmer's quantity and a reminder to count the travel cost; a first-visit guide; 👍/👎 "was this
useful?" (counted in Admin); bigger letters (Me → Letter size). A field-test kit for trying the app with farmers:
[FIELD_TEST.md](FIELD_TEST.md). Looking after the app: [MAINTENANCE.md](MAINTENANCE.md), with a **daily health check**
(feed, retrain, app online, MSP table) that opens a GitHub issue and e-mails the owner when something needs a person.

| Tab | What it does |
|---|---|
| నేడు · Today | Crop, district, quantity, storage → today's live mandi price → the advice, the balance scale, details on demand |
| ధరలు · Prices | Latest mandi prices across Andhra Pradesh, price history, best months to sell |
| నా జాబితా · My list | Saved advice and what the farmer finally sold for; prices they reported |
| ధర చెప్పండి · Tell price | Report today's mandi price (checked by an admin); prices reported by other farmers |
| నేను · Me | Language, details, crops, PIN, feedback, privacy policy, **delete account** |
| Admin | (admins only) counts, approve price reports, farmers and roles, set a new PIN, saved advice, feedback, activity, live-price status |

### How it is built
```
 data.gov.in (Agmarknet) ──twice a day──▶ Supabase (Postgres, Mumbai): live prices, accounts, saved data, row level security
                                                 │
 GitHub Actions, every day 20:30 IST ◀───────────┘
   pipeline/build_models.py: retrain the 25 crop models on stored + live prices, export the trees as JSON,
   check the export equals scikit-learn exactly, write reference forecasts
   web/: unit tests (phone forecast = Python forecast, 160 cases, < 1e-9), type check, build ─▶ GitHub Pages (web app + models)
   on app changes: Capacitor Android build ─▶ signed .aab + .apk ─▶ GitHub Release
 Phone app: React + TypeScript, forecasts run on the phone (works offline), new models downloaded when online
```
- `web/` – the app (React 19, TypeScript, Vite, Capacitor 9, PWA). `npm run dev` · `npx vitest run` · `npx vite build`.
  Settings at build time: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_URL`, `VITE_DATA_URL` (GitHub secrets in CI).
- `pipeline/build_models.py` – daily retraining and export (needs `SUPABASE_URL`, `SUPABASE_ANON_KEY` for live prices).
- `supabase/*.sql` – run in this order in the SQL Editor: `schema.sql`, `live_prices.sql` (put your data.gov.in key in it),
  `account_deletion.sql`, `phone_pin.sql`. Auth settings: confirm email **off**, minimum password length **6**.
- Android signing: the private upload key is a GitHub secret (`MANDI_KEYSTORE_B64`, `MANDI_KEYSTORE_PASSWORD`, `MANDI_KEY_ALIAS`,
  `MANDI_KEY_PASSWORD`) and is never in the repository.
- Tested: 26 end-to-end checks on the real database (sign-up to account deletion, both languages), 102 layout checks
  (every screen, both languages, 360/390/412 px phones: no overlapping or cut-off text), a rapid crop-switching check.

### Research dashboard (Streamlit)
The original analysis dashboard (`dashboard/app.py`, https://sell-now-or-store-andhra.streamlit.app) stays for the project and viva:
back-tests, past weeks and the full notebook results, with email accounts.

### Price in your unit and the earnings calculator

The price card can show the price per kg, quintal, tonne, or per bag / crate / box of the weight the farmer types (paddy starts at 80 kg, the bag traders quote in Rayalaseema). The mandi's own quote (Rs per quintal) is always shown and every other figure is marked as calculated. Bags, crates and boxes are never given an assumed weight; coconut prices are never converted (mandis report them per nut or per weight). **How much will I get?** opens the earnings calculator: bags of different weights, weighed weight minus empty bag, loose kilos, buyer's weight cut, costs and commission, money left after costs (not profit), shareable. Conversion rules and the 14 required test cases: `web/src/lib/units.ts`, `units.test.ts`. Status of the wider specification: `ROADMAP.md`.

### Varieties and their own prices

Each crop's varieties (e.g. paddy BPT 5204 / Samba Masuri, MTU 1001 Vijetha, MTU 1010 Cottondora Sannalu, Sona Masuri; chillies Guntur, Byadgi, Red Top, Teja; banana Chakkarakeli, Amruthapani, Karpura; jaggery Anakapalli) are listed in English and Telugu with **their own mandi price**: the median of the markets in the farmer's district on the latest report day, else of all Andhra mandis that week, with the date and number of mandis. Choosing a variety changes the price used for the advice and shows the price in each mandi. Prices are only Agmarknet reports from the last 30 days; a variety with no recent report says so and is never given another variety's price. The list (147 varieties, 26 crops) is the Supabase table `crop_varieties` (generated by `pipeline/varieties.py`, editable by admins); spellings that mean the same variety (e.g. "1001" and "MTU-1001") are merged. eNAM and private apps were looked at as extra sources: eNAM has no public data feed, and private apps re-publish the same Agmarknet data.

### Opens without an account

The app opens straight to the advice screen (after choosing the language once): today's advice, mandi prices, MSP, weather, storage costs and details work for every crop without an account, and nothing is stored on the server (only a one-time count per device of visits without an account, no personal data: `supabase/guest_counts.sql`). **Login** at the top right opens sign-in / new account. Saving advice, "My list" and telling prices or rents ask the farmer to create a free account; their crop, district and storage choices carry over.

### Storage costs: research, weather and local rents

Storage loss and rent are no longer fixed guesses. For each crop, district and storage choice the app uses:

| Part | Where it comes from |
|---|---|
| Loss in storage (average season) | **Each crop its own figure**: the average of the two national surveys of farm-storage and godown losses, ICAR-CIPHET 2015 and NABCONS 2022 (e.g. paddy 0.13 %/month, red gram 0.26, black gram 0.19, groundnut 0.03, dry chillies 0.31), spread over 3 months of storage; onion from ICAR-DOGR / NHRDF. Crops missing from the surveys (castor, ajwain, tamarind, jaggery) use similar crops and are marked "estimate" (`pipeline/storage_science.py`) |
| Longer storage | Pest damage grows with time, by crop group: pulses (bruchids) ×1.7 by 12 weeks, spices ×1.4, cereals ×1.3, oilseeds and jaggery ×1.2, cashew ×1.1 |
| Crop-group weather sensitivity | Pulses react most to heat, oilseeds, cashew and jaggery to damp, cereals and spices to both |
| Loss this season | Changed by the district's weather: Open-Meteo 16-day forecast + 2015–2024 normals for 13 districts (`pipeline/weather.py`, updated in the daily build). Hot, damp weather raises losses (insects grow fastest at 25–32 °C, mould above ~65–70 % air moisture; FAO); cold stores are not affected. The safer-advice backtest also uses each district's normal weather for the season |
| Rent | CWC warehouse tariff (≈ ₹10/q/month), Guntur chilli cold stores (≈ ₹40/q/month); replaced by the **median rent told by farmers of the district** once 3 or more admin-approved reports exist (`supabase/storage_rents.sql`), or by the farmer's own rent ("My rent is different") |
| Interest | 7 % a year (Kisan Credit Card crop loan) |

Today shows the weather **right now** in the district (asked live from Open-Meteo each time the screen opens, refreshed every 15 minutes; only for showing) and the week's forecast with storage warnings (heavy rain, damp air, heat) and a "Storage costs here" card that says where each number comes from. Farmers tell rents in **Tell price → Tell a storage rent**; admins approve them in **Admin → Rents told**. Weather data: [Open-Meteo.com](https://open-meteo.com) (CC BY 4.0).

### How the price moved, why, best mandi, alerts

- **How the price moved**: change since the last report, in a week and in a month, from the farmer's district reports (and variety, if chosen), in the farmer's unit.
- **Why did the price change?**: things seen in the reports, each labelled as an observation and not a proven cause: the same move across Andhra or only here, more or fewer mandis reporting, a different variety/grade mix, the usual seasonal move, below MSP, rain.
- **Best mandi after transport**: the farmer types the vehicle hire per km; mandis are ranked by price minus the trip cost shared over the load. Distances are between district centres × 1.3, shown on screen.
- **Price alerts**: above/below a price in any unit, saved to the account (or the phone for guests) and checked when the app opens.
- **Bag sizes at mandis**: farmers tell how many kg go in a bag/crate/box at their mandi; after admin approval and 2 farmers agreeing, the size appears as a one-tap choice (`supabase/unit_reports.sql`).
- **Ask a question**: typed or spoken, Telugu or English (also Telugu in English letters); answers from the app's data only.
- **Admin, Suspicious prices**: reports over 2.5× or under 0.4× the 30-day median of the same crop and variety (`supabase/price_alerts.sql`).


## Project documents

- `DEVELOPMENT_PLAN.md`: architecture, data freshness, gaps, roadmap and progress checklist (start here)
- `DATA_SOURCE_REGISTRY.md`: every data source with coverage, licence, credentials, reliability and status
- `ROADMAP.md`: feature status against the specification · `MODELS.md`: model tests · `MAINTENANCE.md`: yearly chores
- `tests/run_baseline.sh`: unit, type and browser tests (run before and after every change)

## Folder structure

```
├── web/                              Farmer app (React + TypeScript); web/android, web/ios (Capacitor), web/desktop (Windows/Mac)
├── IOS.md                            iPhone: home-screen app, Xcode, App Store
├── pipeline/build_models.py          Daily retraining, crop tiers and model export for the app
├── pipeline/produce.py               All 91 Andhra mandi crops: Telugu names, groups, pictures
├── pipeline/extra_crops.py           Cleaning for crops beyond the 25 (repeats Notebooks 2-4)
├── play-store/  PLAY_STORE.md         Google Play graphics and step-by-step publishing guide
├── dashboard/app.py                  Research dashboard (Streamlit)
├── dashboard/pages_account.py        Login, My records, Report a price, Profile, Admin pages
├── dashboard/db.py                   Supabase connection: accounts and tables
├── dashboard/live.py                 Live Agmarknet prices: reading and matching to the models' districts
├── supabase/schema.sql               Database tables, security rules, admin view
├── supabase/live_prices.sql          Live price table and the twice-daily fetch from data.gov.in
├── supabase/account_deletion.sql     Farmers delete their own account (Play policy)
├── supabase/phone_pin.sql            Mobile + PIN login support (admin can set a new PIN)
├── supabase/all_crops.sql            Crop names for every mandi commodity (tags live prices)
├── supabase/health_and_reports.sql   Feed health for the daily check; approved farmer reports for the models
├── supabase/support_contact.sql      Helper phone/WhatsApp shown under "Forgot PIN?" (set in Admin)
├── pipeline/msp.py                   Government MSPs by season (update yearly)
├── pipeline/health_check.py          Daily health check (.github/workflows/health.yml)
├── pipeline/make_crops_sql.py        Regenerates supabase/all_crops.sql from produce.py
├── MAINTENANCE.md  FIELD_TEST.md      Looking after the app; testing it with farmers
├── .github/workflows/app.yml         Daily retrain + tests + web deploy + signed Android build
├── data/                             Raw Andhra Pradesh data, cleaned data and all results
├── models/                           Best ML model and 80% interval models per crop and horizon (joblib)
├── notebooks/01 ... 06               The six notebooks, run in order
├── notebooks/apconfig.py             Shared settings: crops, regions, storage types, chart style
├── extract_andhra.py                 Downloads the all-India files and keeps Andhra Pradesh
└── requirements.txt
```

## Rebuilding everything

```bash
python extract_andhra.py        # downloads about 0.9 GB year by year, keeps Andhra Pradesh (20 MB)
# then run notebooks 01 to 06 in order
```

## References

1. Harish Nayak et al., 2024, *Scientific Reports* 14:17203
2. Avinash et al., 2024, *Statistics and Applications* 22(2)
3. Suresha et al., 2021, *Asian Journal of Research in Computer Science* 12(4)
4. Jain et al., 2020, IBM Research India (arXiv 2009.04171)
5. Ma et al., Carnegie Mellon University (arXiv 1812.05173)
6. Ajmal et al., 2024, *AJAEES* 42(3)
7. Patil et al., 2026 (arXiv 2604.01792)
8. Roy et al., 2024, RBI Working Paper 08/2024
9. Bhattacharya and Chowdhury, 2021, NIPFP Working Paper 336
10. Indhushree and Reddy, 2015, *Journal of Research ANGRAU* 43(3-4)
11. Gammelli et al., bike-sharing demand forecasts for inventory management (arXiv 2108.00858)
12. Theodorou et al., 2025, *European Journal of Operational Research* 322(2)
13. Romano, Patterson and Candès, 2019, Conformalized quantile regression, NeurIPS

Data: AGMARKNET via data.gov.in (GODL-India), compiled as *India Mandi Daily Commodity Prices (2001-2026)* on Hugging Face.
