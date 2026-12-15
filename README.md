# Sell Now or Store? Andhra Pradesh

**Forecasting mandi prices for 25 crops in Andhra Pradesh, and testing in rupees whether a forecast helps a farmer decide when to sell.**

Foundations of Data Science project, Amrita Vishwa Vidyapeetham, Bengaluru
Janani Sree (BL.SC.U4CSE24227) · Shreyash Shanmukh Piriya (BL.SC.U4CSE24037)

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

## The app

**Live:** https://sell-now-or-store-andhra.streamlit.app · **Android / Mac / Windows apps:** see the repository's Releases.

A Streamlit app in a mandi style (signboard, LED price board, chalkboard rate card, tarazu, jute sacks, patti receipt,
khata ledger), with Telugu labels, laid out for phones first. A farmer picks a crop, mandi, quantity and storage type,
then a district, date and today's price, and gets 4-, 8- and 12-week forecasts with a sell-or-store verdict.
Perishable crops get a price outlook instead of a storage verdict.

Farmers sign in with email and password (Supabase Auth). The app then has five pages:

| Page | What it does |
|---|---|
| 🌾 Mandi desk | Forecast and verdict; **💾 Save this decision** stores it with the forecast |
| 📒 My records | Saved decisions, the price the crop was really sold at, CSV download; own price reports and their status |
| 📣 Report a price | Send today's mandi price (checked against the usual price); see prices other farmers reported (approved only) |
| 👤 Profile | Name, phone, district, village, main crops (the desk opens on the first one), farm size, password, feedback |
| 🛡️ Admin | Only for admins: counts, approve or reject price reports, farmers and roles, all decisions, feedback, activity |

### Database (Supabase, Postgres)

`supabase/schema.sql` creates everything. Tables: `profiles` (made automatically at sign-up), `saved_decisions`,
`price_reports`, `feedback`, `app_events`, and the view `admin_overview`. Row level security on every table:
a farmer can only read and change their own rows, sees other farmers' price reports only after an admin approves them,
cannot approve reports or make himself admin; admins can read everything. Anonymous visitors can read nothing.
These rules were tested against the live database (14 checks, all passed).

### Set up your own copy

1. Create a free Supabase project, open **SQL Editor**, paste `supabase/schema.sql` and run it.
2. **Authentication → Sign In / Providers:** turn off *Confirm email* (farmers are signed in straight away), minimum
   password length 8. **URL Configuration:** Site URL = your Streamlit app address (used by password-reset links).
3. In Streamlit Cloud, **App settings → Secrets** (or locally in `.streamlit/secrets.toml`, which git ignores):
   ```toml
   [supabase]
   url = "https://YOUR-PROJECT.supabase.co"
   anon_key = "YOUR anon public key (Project Settings → API Keys → Legacy)"
   app_url = "https://YOUR-APP.streamlit.app"
   ```
4. Sign up in the app, then make yourself admin in the SQL Editor:
   `update public.profiles set role = 'admin' where email = 'you@example.com';`

Without secrets the app still runs, as the plain forecast desk without accounts.

```bash
pip install -r requirements.txt
streamlit run dashboard/app.py
```

### Phone and laptop apps

`android/` (WebView app, keeps the login) and `desktop/` (Electron) open the live app. Pushing a change to either
folder makes GitHub Actions build `MandiDeskAP.apk`, a Mac `.dmg` and a Windows `.exe` and publish them as a Release.
The APK is signed with the project key in `android/app/andhra-release.keystore`, so new versions install over old ones.

## Folder structure

```
├── dashboard/app.py                  Streamlit app (forecast desk, menu, phone layout)
├── dashboard/pages_account.py        Login, My records, Report a price, Profile, Admin pages
├── dashboard/db.py                   Supabase connection: accounts and tables
├── supabase/schema.sql               Database tables, security rules, admin view
├── android/  desktop/                Phone and laptop apps; .github/workflows/build-apps.yml builds them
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
