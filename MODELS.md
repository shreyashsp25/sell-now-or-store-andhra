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
