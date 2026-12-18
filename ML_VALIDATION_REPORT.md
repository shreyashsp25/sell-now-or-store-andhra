# ML validation report

Only measured results. Source of truth: each crop file's `check` / `short.check` in the published data, written by the
daily build (`pipeline/build_models.py`, `pipeline/short_term.py`); the model comparison in `MODELS.md`
(`pipeline/compare_models.py`, `data/model_comparison.csv`). Updated **18 Dec 2026** from the live site's data.

## 1. Production models

| Model | Target | Inputs | Training / test | Status |
|---|---|---|---|---|
| Main forecast (per crop × district) | log price change at 4, 8, 12 weeks; quantiles 10/50/90 % | price vs its past-year median, week of year, district | trained on weeks before each crop's cut week, tested on later weeks it never saw; retrained daily | PASS (metrics below) |
| Short forecast | log change at 1, 2, 4 weeks; quantiles 10/50/90 % | + last 1 and 4 week moves, 8-week jumpiness, rest of Andhra, season | same split; shown only if ≥ 3 % better than "no change" and 80 % range coverage 65–95 % | PASS for the horizons shown; others hidden |
| Phone inference | the same trees exported to JSON and run in the app | — | build checks the export equals scikit-learn | PASS: largest difference 0.00e+00 (build 18 Dec 2026) |
| SHAP explanations | contributions of the short model's 50 % forecast | — | build checks base + contributions = model output within 1e-6, else drops them | PASS |

Algorithm: scikit-learn 1.9.1 HistGradientBoostingRegressor (quantile loss). Training data: Agmarknet weekly district
panel 2005-01-03 → 2026-04-20 (`data/weekly_panel.parquet`, `data/extra_weekly_panel.parquet`) + live weeks from
Supabase since 2026-04-21.

## 2. Main model on unseen weeks (live data, 18 Dec 2026)

Mean absolute error of the log price change, averaged over the 4, 8 and 12-week horizons (0.05 ≈ 5 % off). "Caution"
crops are shown with a "less sure" warning; crops not listed are prices-only (no advice model).

| Crop | Tier | Model | Seasonal guess | No change | Test rows (12 w) |
|---|---|---|---|---|---|
| Ajwain | full | 0.1845 | 0.2086 | 0.1966 | 289 |
| Bengal Gram | full | 0.0882 | 0.0915 | 0.0889 | 1213 |
| Black Gram | full | 0.1067 | 0.1062 | 0.1051 | 931 |
| Brinjal | full | 0.3001 | 0.4465 | 0.3760 | 339 |
| Cabbage | full | 0.3457 | 0.3660 | 0.3549 | 238 |
| Castor Seed | full | 0.0745 | 0.0756 | 0.0725 | 405 |
| Cluster Beans | full | 0.3165 | 0.4112 | 0.3982 | 95 |
| Cotton | full | 0.0513 | 0.0526 | 0.0490 | 891 |
| Dry Chillies | full | 0.1978 | 0.2065 | 0.2001 | 718 |
| Green Chilli | full | 0.2851 | 0.2989 | 0.3056 | 315 |
| Groundnut | full | 0.0758 | 0.0804 | 0.0763 | 1264 |
| Jaggery | full | 0.0658 | 0.0697 | 0.0685 | 1174 |
| Lemon | full | 0.3861 | 0.3631 | 0.6345 | 321 |
| Lime | full | 0.3656 | 0.3868 | 0.5889 | 229 |
| Maize | full | 0.0272 | 0.0314 | 0.0259 | 1160 |
| Onion | full | 0.3373 | 0.3527 | 0.4037 | 409 |
| Paddy | full | 0.0226 | 0.0258 | 0.0226 | 2937 |
| Potato | full | 0.1618 | 0.1805 | 0.1733 | 226 |
| Rice | full | 0.0441 | 0.0506 | 0.0431 | 1463 |
| Ridge Gourd | full | 0.2544 | 0.3189 | 0.3187 | 237 |
| Sunflower | full | 0.1145 | 0.1189 | 0.1140 | 922 |
| Tomato | full | 0.4800 | 0.5795 | 0.5734 | 785 |
| Bajra | caution | 0.0152 | 0.0168 | 0.0133 | 298 |
| Cashew | caution | 0.0425 | 0.0496 | 0.0379 | 480 |
| Cauliflower | caution | 0.2481 | 0.3177 | 0.2560 | 97 |
| Groundnut Kernels | caution | 0.0566 | 0.0638 | 0.0537 | 569 |
| Jowar | caution | 0.0451 | 0.0490 | 0.0403 | 403 |
| Papaya | caution | 0.1162 | 0.1591 | 0.0582 | 168 |
| Red Gram | caution | 0.1121 | 0.1100 | 0.1055 | 897 |
| Turmeric | caution | 0.1084 | 0.1031 | 0.0972 | 693 |

Reading: the model beats the seasonal guess for 26 of 30 crops (not for Black Gram, Lemon, Red Gram, Turmeric). Against "no change" it is clearly better for fast-moving
vegetables and fruit, about equal for paddy, and within 5 % worse for rice, cotton, castor, black gram, maize and sunflower
(the "less sure" rule starts above 5 %). Grain prices move little in 4–12 weeks, so "no change" is hard to beat.

## 3. Model comparison (unseen years, 41 crops, 123 crop × horizon cases; `MODELS.md`, 17 Dec 2026)

| Model | Mean error |
|---|---|
| HistGradientBoosting (in the app) | 0.1551 |
| XGBoost | 0.1557 |
| LightGBM | 0.1559 |
| Random Forest | 0.1608 |
| CatBoost | 0.1614 |
| SARIMAX | 0.1667 |
| Seasonal guess | 0.1683 |
| No change | 0.1755 |

Not tested: Prophet, LSTM, Temporal Fusion Transformer, GNN (reasons in `MODELS.md`).

## 4. Short forecasts shown (live data, 18 Dec 2026)

Ajwain (1, 2, 4 w) · Tomato (1, 2, 4 w) · Lime (1, 2, 4 w) · Lemon (1, 4 w) · Ridge Gourd (2, 4 w) · Dry Chillies (2 w) ·
Castor Seed (4 w) · Brinjal (4 w) · Green Chilli (4 w). Medians over all tested crops: gain vs no change 0.0 % (1 w),
0.2 % (2 w), 0.9 % (4 w); 80 % range coverage 72–74 %; direction right 49–58 % (`MODELS.md`).

## 5. Not available / not done

| Item | Status | Reason |
|---|---|---|
| Next-day and 3-day forecasts | NOT APPLICABLE | daily data only since Apr 2026; cannot be tested fairly yet |
| Variety-level models | NOT STARTED | variety history week counts not loaded yet (KNOWN_ISSUES #1); eligibility rule: ≥ 500 weeks and ≥ 150 since 2018 |
| Model version registry, drift monitoring, rollback | NOT STARTED | plan A2 |
| Arrival-based features | BLOCKED | no arrival quantities in the feeds |

## 6. Part 3.5B data notes for the next model work (18 Dec 2026)

- **Production models unchanged:** 13 older districts, weekly medians, archive + live after 20 Apr 2026.
- **The 10-year backfill fills `mandi_prices` with daily rows from the same Agmarknet resource as the archive.** The build reads live weeks only after the archive's end (`week >= panel_last`) and master data reads rows ≥ 21 Apr 2026, so nothing is counted twice.
- **Variety-level data is now queryable:** `price_history_summary` (12,045 rows), `variety_coverage`, and `matrix_commodity_variety.csv` (241 of 743 entries have ≥ 104 observations).
- **Training targets:** nearby or reference quotes (levels C–F) and model estimates are never stored as observations.
- **Before forecasting by current district or mandi** (planned in Part 8), a model needs:
  - market → current district (done: `market_id_of`, `markets.district_lgd`);
  - enough history per current district (Polavaram has none under its new name);
  - a walk-forward test against the current 13-district models.

  The current models stay in use until such a test passes.
