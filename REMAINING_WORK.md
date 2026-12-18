# Remaining work (six consolidated prompts)

Status words as in CLAUDE.md. Detail lives in the named documents; this file stays short.

## Prompt 1: quantity / units and universal forecasting (19 Dec 2026)
- [x] Objective 1, quantity and price units: done in Part 3.5C.1 (34dedf7); regression tests re-run after the ML changes.
- [x] Shared (pooled) model, all crops, horizons 1/3/7/14/30/60/90 days, calibrated 80% ranges (MODELS.md).
- [x] Learner comparison (LightGBM, XGBoost, CatBoost, baselines), cold-start and held-out districts (`data/pooled_comparison.csv`).
- [x] All-India history: `public.interstate_daily` (state pages + sampled days), backfill job `interstate-backfill`.
- [x] Wheat: trained and tested on other-state and all-India prices; outlook passes at every horizon; Eluru journey tested.
- [x] Every crop: quantity, storage inputs, money timing, break-even and what-if sums; tested outlook where one passed.
- [x] Daily retraining with promotion / rollback; prediction log (`private.forecast_log`); eligibility re-checked daily.
- [x] `ALL_CROP_FORECAST_COVERAGE.csv` (per crop: training counts, method, geography, horizons, errors, limitations).
- [ ] Other-state history for the remaining ~115 commodities: queued (460+ state pages); coverage grows with each daily build.
- [ ] Variety- and single-mandi-level outlooks (levels 1 of the hierarchy): not built; too few rows per variety-mandi.
- [ ] Arrivals as a feature: no arrivals in the archive or the live feed.
- [ ] Prediction log vs real prices (accuracy dashboard): log exists; the comparison view is not built.

## Prompts 2-6
Not started (each begins only when asked).
