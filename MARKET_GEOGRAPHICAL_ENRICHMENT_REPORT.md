# Market geographical enrichment report (Part 3.5B)

18 Dec 2026. All counts are database queries.

## 1. Directory before and after

| Item | 3.5A | 3.5B | How |
|---|---|---|---|
| Districts (LGD) | 28 | 28 | unchanged |
| Mandals | 688 | 688 | unchanged |
| Market committees | 189 (188 placed) | 189 (188 placed) | No new official list reachable (market.ap.nic.in down) |
| Principal yards / sub-yards / Rythu Bazars | 231 / 2 / 39 | 231 / 2 / 39 | — |
| Markets placed in a current district | 258 | 258 | — |
| Agmarknet 2.0 official Andhra markets | — | 220, **all 220 matched** to the directory, 0 district conflicts | New catalogue adapter (weekly) |
| Unresolved geography | 15 (14 market_unplaced + 1 committee) | 15 | Not in the current Agmarknet catalogue (Rythu Bazars last seen 2004–2013; Vayalapadu / Vepanjari 2025) |
| e-NAM membership | 0 known | **33 yes**, 200 no (as of 30 Jul 2024), 39 not applicable | Lok Sabha Unstarred Q.1229 (30 Jul 2024), Annexure-V, complete Andhra list; Vemuru matched with medium confidence |
| Verified coordinates | 0 | **0** | OSM gives candidates only; an admin must verify |
| Location candidates | 0 | 2 "approximate market area" from 18 markets tried (OSM Nominatim, one a minute, all 233 yards will be tried) | Only results whose own town matches the market are kept ("Guntur market yard" → Tenali's yard: rejected) |
| Verified addresses | 0 | **0** | No official directory with addresses was reachable |

## 2. The reference figures reconciled

| Figure | Source and date | Definition |
|---|---|---|
| 217 AMCs, 324 market yards including sub-yards | West Godavari district site, AP Marketing Department page (no date on the page) | Committees vs yards (a committee runs one principal yard plus sub-yards) |
| 214 AMCs | market.ap.nic.in profile (3.5A, page then reachable through a search result) | Committees, different date |
| 318 regulated markets (2023); 364 (2020), 327 (2021), 329 (2022) | Rajya Sabha PQ 263 (9 Feb 2024), Annexure-I | "Regulated markets" in the ministry's yearly series: principal + sub-yards notified under the Act; falls as yards are merged |
| 33 e-NAM mandis | Lok Sabha Q.1229 (30 Jul 2024); same 33 on 30 Jun 2025 | Subset of APMC yards |
| 220 / 226 | Agmarknet 2.0 catalogue (18 Dec 2026) | Markets that report prices to Agmarknet: 220 in the catalogue's Andhra list (226 when two-district duplicates are counted) |

These are different things: committees, all notified yards and price-reporting markets. The directory follows the last definition (272 entries, including Rythu Bazars and historical names). The gap to 318 / 324 is yards that never report prices to Agmarknet. They cannot be added with a verified name and location until an official yard list is reachable. No market was invented to close the gap.

## 3. New districts

The district × commodity matrix (`reports/matrix_district_commodity.csv`) shows reporting markets in every district.

- **Polavaram:** 1 market (Rampachodavaram). It has 1 commodity reporting now and 3 more seen earlier in 2026; no archive history under the new name.
- **Markapuram:** current for 3 commodities.
- **Alluri Sitharama Raju:** current for 4 commodities.
- **Annamayya:** current for 4 commodities.

## 4. How locations are handled

- **Precision levels.** `markets.location_precision` is one of: verified_entrance, verified_premises, approximate_market_area, town_centroid, unverified, unknown. Every market is "unknown" today.
- **Candidates.** `market_locations` holds candidates with their source, OSM id, licence (ODbL), precision and confidence.
  - Anon users see only verified rows.
  - An admin who marks a candidate verified copies its coordinates to the market (never a town centroid).
- **Straight-line distance** is not shown anywhere, and road distance is not computed.
