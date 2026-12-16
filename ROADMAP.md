# Mandi Desk AP: status against the "Market Intelligence Platform" specification

Updated 17 Dec 2026. Honest status: **Done** = live and tested; **Partly** = a working first version; **Pending** = not built yet (reason given).

| # | Area | Status | What exists / what is missing |
|---|---|---|---|
| 1 | Variety-wise prices | **Done** | 147 varieties, 26 crops (`crop_varieties` table, Telugu + English, mandi spellings merged); each variety's own Agmarknet price (district, else Andhra), min–max, per-mandi list, date. No variety is given another's price. |
| 1 | Sub-variety / grade / processing stage | Partly | Agmarknet `grade` shown on the Prices list when it is not the usual FAQ/Local; raw vs processed are separate crops (paddy/rice, groundnut/kernels, raw cashew/W320). |
| 2–4 | Trading units + conversion engine | **Done** | `web/src/lib/units.ts`: kg, quintal, tonne, bag / crate / box of a typed net weight, piece / dozen / hundred / thousand. No assumed bag or crate weight, no pieces→kg, no litres→kg; invalid factors refused. All 14 required test cases in `units.test.ts`. |
| 5 | Preferred unit per crop | **Done** | Remembered per crop on the phone; price card shows the chosen unit, the original quintal quote and equivalents, labelled "calculated". Verified hint: paddy 80 kg bags (Rayalaseema, Deccan Chronicle). Coconut: unit not verified → never converted. |
| 5 | Mandi-specific units | Pending | No public source lists each mandi's bag size; needs farmer/admin reports (same pattern as storage rents). |
| 6 | Earnings calculator | **Done** | `/calc`: mixed bag weights, gross/tare, loose kg, buyer's weight cut (weight only, never charged twice), 7 cost items, commission %, mandi fee %, itemised result, share; says it is not profit. |
| 7 | UI: variety + unit pickers | **Done** | Searchable variety card, unit chips; State→District→Commodity→Variety→Unit→Quantity. Mandi picker: Partly (nearby mandis listed). |
| 8 | Telugu / English | **Done** | All screens; selection, units, varieties kept on switch. Telugu transliterated search: Partly. |
| 9, 13 | Price factors / ML features | Partly | Used now: price history, seasonality, district, MSP, weather (storage), arrivals not yet. Policies, futures, fuel, festivals: Pending (data sources to be verified). |
| 10 | Quality parameters | Pending | Needs lot-level quality + price data to value quality honestly. |
| 11 | Data sources | Partly | Agmarknet (both data.gov.in feeds, daily, 2026 + history), Open-Meteo weather, CWC/CIPHET/NABCONS research. eNAM: no public feed. IMD/APEDA/NCDEX: Pending. |
| 12, 14 | ML forecasting | Partly | HistGradientBoosting quantile models (crop × district), walk-forward backtest, safer-decision backtest, daily retraining. CatBoost/LightGBM comparison, 1–30 day horizons, per-variety models: Pending (per-variety history only since Apr 2026). |
| 15 | "Why did the price change?" | Partly | Observation-based card on Today: week change here vs the rest of Andhra, more/fewer mandis reporting, variety/grade mix changed, usual seasonal move, below MSP, rain alert. Labelled "not proof of the cause". SHAP explanations of the model: Pending (after the CatBoost comparison). |
| 16 | Dashboard | Partly | Today + Prices tabs: price, min–max, history chart, nearby mandis, MSP, weather, forecasts with ranges. Change since the last report / in a week / in a month (in the farmer's unit), report age shown. Arrival quantities (not in the public feeds), multi-variety charts: Pending. |
| 17 | Best mandi after costs | **Done** (first version) | Mandis ranked by price minus trip cost: farmer types vehicle hire per km, shared over the load; distance between district centres × 1.3 (shown). Distance inside a district taken as 0; loading/waiting not included (said on screen). |
| 18 | Sell now or hold | **Done** | 4/8/12-week options, storage loss + rent + interest, break-even, chance, safer rule. |
| 19 | Price alerts | Partly | Set in any unit (kept per quintal), above/below, per crop and variety; saved to the account (`price_alerts`, own rows only) or on the phone for guests; checked each time the app opens, with a phone notification if allowed. Alerts while the app is closed need push notifications (FCM): Pending. |
| 20 | AI assistant (RAG, voice) | Pending | Needs an LLM service and keys. Voice read-out exists (Listen). |
| 21 | Image quality | Pending | No labelled dataset. |
| 22–23 | Database / admin | Partly | Supabase: prices, varieties, storage rents, reports, admin approvals, price alerts; admin "Suspicious prices" tab (reports over 2.5× or under 0.4× the 30-day median of the same crop + variety). Unit/packaging tables: Pending. |
| 24 | Reliability | **Done** | RLS, no keys in code, offline cache, stale warnings, retries, daily health check. |
