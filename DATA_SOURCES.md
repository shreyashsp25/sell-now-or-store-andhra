# Data sources: what the app uses, and what was checked (17 Dec 2026)

| Source | Used? | Access | What it gives | Decision |
|---|---|---|---|---|
| **AGMARKNET via data.gov.in** (resources 9ef84268 current, 35985678 variety-wise) | **Yes, daily** | Free API key (kept only in Supabase `private.config`, never in code) | Min / max / modal price per mandi, commodity, variety, grade, date. Prices in ₹/quintal. **No arrival quantities in these feeds.** | Main price source. History 2004–2025 from the project dataset + live data since Apr 2026. |
| **Open-Meteo** | **Yes** | Free, no key | 16-day forecast, 2015–2024 daily history for the 13 district centres | Weather in storage-loss estimates, alerts, live weather strip. |
| **e-NAM** | No | No public data feed (trade data only inside the logged-in portal) | — | Not possible without an agreement with SFAC/e-NAM. |
| **IMD** (api.imd.gov.in) | No | APIs (city forecast, district rainfall, district warnings, nowcast) work only from **whitelisted IP addresses**, approved by email to IMD | District rainfall and warnings | The app's daily job runs on GitHub's servers, whose IP addresses change, so IMD cannot whitelist them. Needs a fixed-IP server and IMD's approval. Open-Meteo is used instead. |
| **NCDEX** | No | No free API. Spot and futures prices are sold through licensed data vendors | Daily spot prices (₹/quintal) for some mandis (Nizamabad turmeric, Erode maize …) and futures | Needs a paid licence. Futures are also a different thing from a farmer's mandi price. |
| **APEDA Agri Exchange** | No | Web reports only (no API); data from DGCIS | Export quantity and value by product, country, year/month | Could add yearly/monthly export context later; it does not change a mandi price this week, so not added now. |
| **FAOSTAT** | No | Free API and bulk files | National producer prices (annual, some monthly), production, trade | All-India and yearly: too coarse for district mandi decisions. Could be added as background. |
| **CACP / MSP** | **Yes** | Official MSP announcements (typed into `pipeline/msp.py` with their dates) | MSP per crop and season | MSP line on charts, "below MSP" notes. Kept separate from market prices. |
| CIPHET 2015, NABCONS 2022, CWC | **Yes** | Published reports | Storage losses, warehouse rents | Storage cost estimates (sources listed in `pipeline/storage_science.py`). |
| Farmers (this app) | **Yes** | Logged-in reports, admin-checked | Mandi prices, storage rents, bag sizes, lot quality | Used only after an admin approves (prices, rents, bag sizes); lot quality stays private. |

Nothing in the app is a made-up price, bag weight, conversion factor or forecast. Where a source is missing, the app says the
information is not available.
