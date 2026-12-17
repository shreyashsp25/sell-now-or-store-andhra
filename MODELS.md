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
