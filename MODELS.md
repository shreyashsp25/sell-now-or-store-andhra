# Which forecasting model? A fair comparison

Run: `pip install lightgbm xgboost catboost statsmodels` then `python pipeline/compare_models.py` (17 Dec 2026, about 25 minutes). Full results per crop and horizon: `data/model_comparison.csv`.

**The test.** Every model does the app's job: from a week's price in a district, predict the change to 4, 8 and 12 weeks later.
Models learn only from years before each crop's cut week and are scored on the later years they never saw
(41 crops, 123 crop × horizon cases). Score: mean absolute error of the log price change
(0.10 ≈ 10% off). Lower is better. The tree models all get the same inputs as the app's model (price vs its 1-year median,
week of the year, district).

| Model | 4 weeks | 8 weeks | 12 weeks | All | Best in (crop × horizon) |
|---|---|---|---|---|---|
| HistGradientBoosting (app) | 0.1221 | 0.1616 | 0.1816 | 0.1551 | 13 |
| XGBoost | 0.1214 | 0.1626 | 0.1830 | 0.1557 | 15 |
| LightGBM | 0.1225 | 0.1620 | 0.1831 | 0.1559 | 7 |
| Random Forest | 0.1266 | 0.1675 | 0.1883 | 0.1608 | 3 |
| CatBoost | 0.1250 | 0.1679 | 0.1912 | 0.1614 | 13 |
| SARIMAX | 0.1222 | 0.1722 | 0.2058 | 0.1667 | 16 |
| Seasonal guess | 0.1302 | 0.1753 | 0.1994 | 0.1683 | 1 |
| No change | 0.1280 | 0.1834 | 0.2152 | 0.1755 | 55 |

**What this shows**

- The app's model (HistGradientBoosting) has the lowest average error. XGBoost and LightGBM are within 0.5% of it,
  CatBoost and Random Forest are worse, and SARIMAX (ARIMA(1,1,1) with yearly terms, per district) is worse at 8–12 weeks.
  Switching would not make the advice better, so the app keeps its model (it also runs inside the phone, offline).
- "No change" (the price stays the same) is a strong rival: it is the single most frequent winner. For these crops the
  app's model is more than 5% worse than "no change" on unseen years: Bajra, Cashew, Copra, Coriander Leaves, Cotton, Groundnut Kernels, Jowar, Jute, Maize, Orange, Papaya, Red Gram, Turmeric, Wheat.
  From now on the daily build marks such crops **less sure** (tier "caution"; the app shows a warning). Their advice is
  still given, because it rests on the price range and storage costs, not on a single number.
- Not tested, and why: **Prophet** (needs a heavy compiled install; SARIMAX covers the same seasonal-baseline role);
  **LSTM / Temporal Fusion Transformer** (deep models need far more data than ~10 years of weekly prices per district);
  **GNN** (mandi-network model: a research project). Any of them can be added to `compare_models.py` and adopted only if
  it wins on this same test.


## Short forecasts: 1, 2 and 4 weeks (`pipeline/short_term.py`, runs in the daily build)

Features known at the forecast week only: price vs its past-year median, change over the last 1 and 4 weeks, how jumpy the
last 8 weeks were, the rest of Andhra's level and last move, time of year, district. Quantile models (10/50/90%) learn from
weeks before each crop's cut week and are scored on the weeks after it. Scores: MAE, RMSE, WAPE, direction right, 80% range
coverage and quantile loss, saved in each crop file (`short.check`).

A horizon is shown **only** if it beats "the price stays the same" by at least 3% **and** its 80% range held the real price
65–95% of the time. Everything else is hidden, and the app says why.

| Horizon | Crops tested | Shown in the app | Median gain vs no-change | Median 80% range coverage | Median direction right |
|---|---|---|---|---|---|
| 1 week | 29.0 | 4 | 0.0% | 72% | 49% |
| 2 weeks | 29.0 | 5 | 0.2% | 74% | 57% |
| 4 weeks | 29.0 | 8 | 0.9% | 73% | 58% |

Shown now (17 Dec 2026 build): Ajwain (1w, 2w, 4w); Brinjal (4w); Castor Seed (4w); Dry Chillies (2w); Green Chilli (4w); Lemon (1w, 4w); Lime (1w, 2w, 4w); Ridge Gourd (2w, 4w); Tomato (1w, 2w, 4w). Mostly vegetables and fruit, whose prices
swing fast; for grains, pulses, cotton and most oilseeds no short model beat "no change", so none is shown.

**Next day and 3 days** are not offered: daily mandi data exists only since April 2026 (8 months), too short to test a
daily model fairly on unseen data. The 1-week forecast is the shortest one that can be checked honestly.

**SHAP** (TreeExplainer on the 50% model) splits each forecast into: price level vs usual, recent moves, jumpiness, rest
of Andhra, time of year, district. The build checks that the parts add up exactly to the model's number (or drops them).
The app shows them as "how the model got its number", never as proven causes.


## Shared (pooled) model for every crop: `pipeline/pooled.py` (Prompt 1, 19 Dec 2026)

One LightGBM model per horizon and quantile (10/50/90%) learns from **all** price series together: 13 older Andhra
districts and Andhra as a whole (Agmarknet archive 2001 to Apr 2026, 1.90 million daily rows, plus live rows), other
states and all-India (`public.interstate_daily`, Agmarknet via data.gov.in: state pages and sampled Wednesdays).
Horizons: next trading day, 3, 7, 14, 30, 60, 90 days. Train: target date before 1 Jul 2021; 80% ranges calibrated
(conformal, per geography level) on Jul 2021 to Dec 2022; scored on origins from 1 Jan 2023 (never seen in training).
Features use only data up to the forecast day (lags 1 to 365 days, 90/365-day medians, 30-day volatility, season,
Andhra and all-India moves of the same crop, crop / geography / group). No arrivals: the archive has none.

Run of 19 Dec 2026 (983,681 origins, 673 series; test rows from 2023):

| Horizon | Test rows | MAE (log change) | No change | Seasonal guess | 80% range held |
|---|---|---|---|---|---|
| 1 day | 67,890 | 0.0618 | 0.0655 | 0.0666 | 81% |
| 3 days | 66,964 | 0.0782 | 0.0845 | 0.0863 | 81% |
| 7 days | 67,048 | 0.0924 | 0.1009 | 0.1028 | 81% |
| 14 days | 65,361 | 0.1077 | 0.1188 | 0.1199 | 81% |
| 30 days | 62,262 | 0.1315 | 0.1514 | 0.1477 | 81% |
| 60 days | 57,793 | 0.1559 | 0.1897 | 0.1787 | 82% |
| 90 days | 54,342 | 0.1745 | 0.2142 | 0.2006 | 79% |

**Learner choice** (`pipeline/pooled_compare.py`, same rows, median only, `data/pooled_comparison.csv`): 7 days LightGBM
0.0934, XGBoost 0.0937, CatBoost 0.0941 (and 10x slower); 30 days 0.1350 / 0.1357 / 0.1360. LightGBM kept.
HistGradientBoosting could not be compared on this frame (scikit-learn 1.9.1 stops while binning).
**Cold start** (crop removed from training): beats no change at 30 days for Soyabean, Banana, Tamarind, Maize, Turmeric,
Mango; not for Ragi, Green Gram, Sesame (their prices barely move; "no change" is hard to beat).
**Held-out districts** (Kurnool, West Godavari removed): 30 days 0.1307 vs no change 0.1532.

**Shown in the app only** where, for that crop and geography level, the model beat "no change" by 3% on at least 30
test origins over 8+ weeks and its 80% range held 65-95% of prices (same rule as the short forecasts). Re-checked every
daily build. The app names the geography: your district area, Andhra, another state, or all-India, never "local" for a
broader outlook. Crops whose own 4/8/12-week model already gives advice see only the 1- and 3-day outlooks.

**Wheat**: Andhra has no wheat prices after Sep 2017 (3,139 days). With other states (8,628 state-days: Karnataka,
Chhattisgarh, Telangana, Odisha, Kerala daily; 11 more states on sampled days) the model beat "no change" at every
horizon: e.g. 7 days MAE 0.0799 vs 0.1028 (state level, 2,709 test rows), 30 days 0.0900 vs 0.1125; all-India 30 days
0.0654 vs 0.0784; 80% ranges held 78-84% (60-90 days all-India 66-70%). Eluru farmers therefore get a Wheat outlook from
the nearest state with a tested outlook (Telangana), labelled as such, plus break-even and what-if sums.

**Operations**: model, registry (`data/pooled/registry.json`, version, metrics, promotion note), per-crop scores and the
day's predictions are published with the app. The daily build downloads yesterday's model and keeps it if the new one is
more than 2% worse on the same test rows (rollback). The database copies every day's predictions into
`private.forecast_log` (cron `forecast-log`) so forecasts can be checked against later prices.

## Method selection (Prompt 2)
For each crop x geography x horizon the build compares LightGBM, seasonal guess, 90-day average, exponential smoothing
and two LightGBM ensembles on the calibration period (to 2023-01-01), keeps the lowest MAE, and tests it once on 2023+.
Shown only if it passes the same eligibility (MAE <= 0.97 x no change, 80% range covering 65-95%, n >= 30, 8 weeks).
If nothing passes but the plain "today's price" range covers 65-95% of outcomes, the app shows "No forecast" with that
tested range (labelled baseline, not ML). Statistical methods carry a "not machine learning" note.

## External data in the price model? Feature-group ablation (Prompt 4, 22 Dec 2026, `pipeline/ablation.py`)

Same rows, same split, same learner (pooled LightGBM median, production settings) for every configuration; only the
features change. Rows: 673,848 pooled origins from 2016 (external data start); training: 150,000 rows sampled once per
horizon (identical for all configurations), target date before 1 Jul 2021; calibration Jul 2021 - Dec 2022; test from
1 Jan 2023. External features joined as of the last Monday on or before each origin (publication date where recorded,
else the source's lag; AP crop reports: real posting date for 2023-24/2024-25, crop year + 24 months for older ones).

| Config | Features added | 7 d MAE | 30 d MAE | 90 d MAE |
|---|---|---|---|---|
| A prices only (production) | - | 0.1300 | 0.1753 | 0.2201 |
| B + arrivals | not available (no arrival column in the archive or the live feed) | - | - | - |
| C + weather, NDVI | 14 | 0.1300 | 0.1750 | 0.2199 |
| D + production / yield (USDA, AP crop reports 2010-2024) | 49 | 0.1300 | 0.1756 | 0.2220 |
| E + trade (Comtrade) | 25 | 0.1302 | 0.1757 | 0.2228 |
| F + economy (FX, world prices, fuel, fertiliser, CPI) | 39 | 0.1306 | 0.1769 | 0.2238 |
| G + policy / verified events | 0 usable (DGFT history starts 2024, after the training years) | - | - | - |
| K + calendar (festivals, holidays) | 12 | 0.1301 | 0.1749 | 0.2187 |
| H all | 139 | 0.1302 | 0.1761 | 0.2217 |
| no change | | 0.1453 | 0.2020 | 0.2696 |

(MAE of the log price change; lower is better.) Choosing a group per crop x level x horizon on the calibration years
(>= 2% better there, n >= 30) and scoring it once on 2023+: 7 d 0.1300 -> 0.1300, 30 d 0.1753 -> 0.1750,
90 d 0.2201 -> 0.2185. Out of sample, by group (weighted gain where chosen): calendar +2.6% (28 of 48 better), all
+1.2%, weather +0.9% (29 of 39), economy +0.1%, production -0.3% (8 of 18), trade -3.1% (8 of 34: overfits).
Examples: Tomato 90 d calendar +9 to +12%; Paddy district 90 d production +4.9%; Groundnut 30 d weather +1.5 to +3.2%;
Cotton, Dry Chillies, Turmeric 90 d: every external group was worse.

**Decision:** the production model stays prices-only. No configuration improves the shared model by a meaningful
margin overall, and the per-crop gains are small and mixed. The next candidate is a per-crop challenger limited to
calendar + weather at 30-90 days, entered into the existing method selection (calibration years only) and promoted only
if it passes the usual rule. Results: `data/ablation/results.csv`, `selection.csv`, `per_crop.csv`.

### Crop-specific routing of external features (Prompt 4 continued, `pipeline/selection_p4.py`, in production)
Stratified training rows (all rows of rare crops, at most 5,000 per crop: 279k-296k of 318k-349k eligible per horizon,
131 crops, vs the earlier 150,000-row random sample that under-represented rare crops). Configurations: prices only (A),
weather/NDVI (C), calendar (K), C+K, economy (F), production without crop-report features (D_noSCR); D with crop-report
features only as a sensitivity check. A group is routed to a crop x level x horizon only if it is >= 2% better than A on
Jul 2021 - Dec 2022 AND on 2023 (n >= 30 each); scored once on 2024+.
- Routed: 106 cells, 49 crops (14 d: 8, 30 d: 23, 60 d: 39, 90 d: 36). On the 2024+ test years 76 of 101 routed cells
  with test rows were better than prices-only; all cells together: 60 d 0.2033 -> 0.2021, 90 d 0.2208 -> 0.2187.
- Tomato: 90 d district weather (C) 0.362 -> 0.339 (-6.4%), Andhra 60 d CK -7.7%, 90 d calendar -8.2%; 14/30 d: none.
- Crop-report (scr_) features: estimated publication dates before 2023-24; D vs D_noSCR on 2024+: median difference
  +0.0002 (no gain), better by > 1% in 25% of cells and worse in a similar share. They are never routed.
- Production (`pipeline/pooled.py`): routes in `pipeline/routing.json`; the daily build trains one median model per
  routed group and horizon, enters it as candidate `lgbm_<group>` only for routed cells (elsewhere it equals the shared
  model, so it is never picked), chooses methods on the calibration years as before, and shows a forecast only if it
  passes the usual rule on its own test rows. Ranges for routed models come from calibration residuals. No external
  data at build time -> prices only everywhere. Smoke test (5 crops end to end): models saved, reloaded, routed
  forecasts produced and correctly hidden where they failed the rule.

### Mandi-level and variety-level forecasts (evaluation, `pipeline/mandi_eval.py`)
Shared model over 3,620 crop x mandi and 5,673 crop x mandi x variety series (Agmarknet archive 2001 - Apr 2026; only
variety labels printed by the source, generic ones such as Other/Local/FAQ skipped), partial pooling through crop /
market / variety categories, 10% of markets held out of training. Test 2023+:
| Level | Horizon | MAE | No change | 80% range held | Validated cells (crops) |
|---|---|---|---|---|---|
| mandi (seen) | 7 d | 0.0961 | 0.1023 | 81% | 49 of 129 (25) |
| mandi (seen) | 30 d | 0.1472 | 0.1647 | 81% | 44 of 119 (27) |
| mandi (held-out markets) | 7 / 30 d | 0.0753 / 0.0943 | 0.0839 / 0.1049 | 73% / 71% | 2 of 8 / 1 of 8 |
| variety (seen) | 7 d | 0.0769 | 0.0804 | 80% | 43 of 130 (18) |
| variety (seen) | 30 d | 0.1197 | 0.1337 | 80% | 35 of 121 (23) |
Any horizon: 31 crops have a validated mandi-level cell, 26 crops a validated variety-level cell. Not yet shown in the
app (the app's mandi and variety cards still show quotes, labelled; the district-area outlook stays labelled as such).

### Crop reports in the price model, final routing and data source (22 Dec 2026)
- AP Season and Crop Reports 2004-05 .. 2024-25 (yield, production and cultivated area per season, 26/13/23-district
  layouts, OCR for 2013-14 and 2016-17) tested with every report made available 12 months after its estimated
  publication date (D_SCRcons). Routed only where better than prices-only on 2021-22 and 2023: 15 cells (e.g. Red Gram
  district 90 d 0.185 -> 0.165 on 2024+, Black Gram district 60 d 0.106 -> 0.094; Red Gram Andhra-wide got worse
  0.151 -> 0.163). Median effect over all cells: none (D_SCRcons - D_noSCR = +0.00002).
- Routing (pipeline/routing.json): 120 crop x level x horizon cells, 57 crops; 84 of 114 better on 2024+. In the daily
  build (e24bbc5) a routed model was chosen and shown in 38 cells for 14 crops (calendar 11, economy 9, weather+calendar 8,
  weather 8, production without crop reports 2).
- Other-state daily summaries 2001-2024 are read from the private Parquet archive (pipeline/daily_store.py); inputs and a
  full train + forecast run were identical to the database path before the old years were removed.
