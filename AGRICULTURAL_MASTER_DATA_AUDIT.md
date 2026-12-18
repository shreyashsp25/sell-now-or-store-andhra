# Agricultural master data audit (Part 3.5A, 18 Dec 2026)

Status words as in `CLAUDE.md`. Every number below was produced by a command or query run on 18 Dec 2026; the
commands are listed in section 9. Database counts after the import and the district-by-district coverage table are in
`TESTING_REPORT.md` ("Run of 18 Dec 2026 (Part 3.5A)").

## 1. Previous architecture
| Layer | What it was |
|---|---|
| Price provider | **One**: Agmarknet, read through data.gov.in (resource `9ef84268…` today's prices, `35985678…` variety-wise history), filtered to `state = Andhra Pradesh`, plus the project's 2001–2026 Agmarknet archive (1,858,510 rows). data.gov.in is not a second source: it republishes Agmarknet. |
| Other sources | Open-Meteo (weather), MSP tables, farmers' own reports. No other price, market or geography source was integrated. |
| Geography | 13 pre-2022 districts (the model districts), a hand-written `new_to_old` table mapping each new district to **one** old district, and a 26-name profile list. No mandal data. |
| Markets | No market directory. `markets_by_district` in `index.json`: 180 market names grouped under the 13 old districts, built from price records. |
| District selector (Today, Prices) | `activeDistricts(doc)`: the old districts **for which the selected crop has a model series**. |
| Mandi selector | None. |
| Commodity master | `catalogue_commodities` (146 commodities, Part 3) – already independent of prices. |
| Variety catalogue | `crop_varieties` (742 rows: 147 curated + 595 mandi-reported labels), no classification of what each label is. |

## 2. Root causes (with evidence)
1. **Districts came from price data.** Today/Prices offered only the old districts where the chosen crop has a model
   series. Measured on the live `index.json` (146 crops): **53 crops offered 1 district, 91 offered ≤ 3, only 7 offered
   all 13 old districts, and none offered the 28 current districts.** Examples: Tomato 2 (Chittoor, Kurnool), Mango 2,
   Turmeric 3, Rice 4, Cotton 6.
2. **Changing the crop cleared the district** (`setSel({ crop, district: undefined })` in Today and Prices).
3. **Wrong historical mapping.** `new_to_old` sent whole new districts to one old district. Checked against LGD mandal
   membership: **Polavaram → West Godavari was wrong** (its 11 mandals with a pre-2022 record are all from old East
   Godavari; Polavaram *mandal* is in Eluru district), and **Annamayya → Kadapa was wrong** (19 of its 25 mandals came from
   old Chittoor, 6 from Kadapa). Live records whose market name did not match the archive fell back to this table and were
   put into the wrong district's model series (e.g. Rampachodavaram APMC, Polavaram district).
4. **The 2025 districts were missing**: the profile list had 26 districts (no Markapuram, no Polavaram).
5. **API row limit**: the app asked for 5,000 rows but the database API returns at most 1,000. Paddy (last 45 days):
   **1,000 of 3,138 rows** reached the phone (`content-range: 0-999/3138`); Maize 1,725 rows also truncated.
6. **Not causes** (checked): ingestion pagination (largest day 353 rows against the 5,000 request limit; 248 history and 6
   current fetches, 0 at the cap, 0 failures), the AP state filter (intended), and ML preprocessing (the live table keeps
   every row; models use weekly medians but the app's price lists read the raw rows).
7. **Provider limits that remain:** in 2026 Agmarknet reports **224 market names** and **59 commodities** for Andhra
   Pradesh; 184 markets reported on the latest day. The department lists **214 market committees and 324 market yards**
   (market.ap.nic.in profile; a district page says 217); Parliament answers give **318 regulated markets (2023)** and **33
   e-NAM markets (June 2025)**. Rice: the catalogue held 103 entries but only **2 rice labels had a price in the last 30
   days**: most "varieties" were never going to have prices because they are grain classes, forms or brands (section 6).

## 3. What was built
| Part | Where | Notes |
|---|---|---|
| Districts (28) with LGD codes, Telugu names, HQ, dates | `geo_districts` | LGD via the India LGD Index API mirror; Markapuram 790 and Polavaram 791 effective 31 Dec 2025 |
| Mandals (688) with current district and **pre-2022 district** | `geo_mandals` | current: LGD API; pre-2022: LGD sub-district export taken before the 2022 reorganisation (677 of 688 matched by LGD code; 11 created since) |
| District lineage (old 13 → current 28) | view `geo_district_lineage` | counted in mandals, e.g. Bapatla = Guntur 12 + Prakasam 8; Tirupati = Chittoor 20 + Nellore 11 + Kadapa 5 |
| District spellings | `geo_district_aliases` | every Agmarknet spelling (Chittor, Tirupathi, Anakapally, SPSR Nellore, Dr.B.R.A.Konaseema …) |
| Market committees (189) | `market_committees` | department AMC list (republished copy), deduplicated; 188 placed in a current district |
| Market directory (272) | `markets` | every market name Agmarknet ever reported (457 source names, live + archive) grouped into 272 places: 231 yards, 2 sub-yards, 39 Rythu Bazars |
| Source-name mapping | `market_aliases` | 457 names → market; a name used in two places is keyed with its district (Rompicherla, Chittoor / Palnadu) |
| Market × commodity history | `market_commodity_history` (3,785 archive rows) + `market_commodities` (daily) | statuses: currently reporting (≤ 14 days), reported this year, historically traded; officially listed / seasonal / alternative source / confirmed unavailable are reserved for verified information. No pair is invented. |
| Variety classes | `crop_varieties.kind` + `classify_variety()` | cultivar, official, local, market class, grade, product form, brand, size/colour, unnamed, unresolved |
| Review queue | `master_review` + daily `private.master_sync()` (20:05 IST) | new market names, unknown district names, market reported under a different district |
| Import | `private.master_import_queue/process()` (weekly) | pulls the reviewed `master_full.json` the website publishes; admin edits never overwritten; nothing deleted |
| App | `public/data/master.json`, `lib/geo.ts`, `PlacePicker.tsx` | District ▼ (28) and Mandi ▼ on Today; District ▼ on Prices; profile list 28 |

## 4. Before / after
| | Before | After |
|---|---|---|
| Districts selectable for a crop | 1–13 old districts depending on the crop (53 crops: 1) | **28 current districts for every crop** (unit test: 28 × 146 crops; browser test) |
| District kept when the crop changes | no (reset) | yes (browser test: Mango, Tomato, Cotton keep Polavaram) |
| Districts in the profile | 26 | 28 |
| Mandis a farmer can choose | none | 272 places (any district) + "any mandi in my district"; per district: reporting this crop first, then traded before, then the rest |
| Mandis placed in a current district | none (13 old districts only) | 258 of 272 (246 high confidence, 12 medium); 14 left for review |
| Committees | not in the app | 189 (188 placed; database) |
| Live price rows tied to a market in the directory | – | 47,519 of 47,519 |
| Commodities | 146 (independent master since Part 3) | 146 – unchanged; Agmarknet's own list for AP in 2026 is 59 commodities, the archive 204 commodity names |
| Variety labels | 742, unclassified | 742 classified: 264 cultivar, 29 local, 44 market class, 2 grade, 24 product form, 13 brand, 43 size/colour, 323 unresolved (flagged). Rice: 37 cultivars; 47 grain-class/form/brand labels folded into one section |
| Live rows reaching the phone (Paddy, 45 days) | 1,000 of 3,138 | all 3,138 (paged) |

## 5. Historical district mappings recovered
* 677 of 688 mandals carry their pre-2022 district from the LGD export (11 new mandals have none).
* Market level: each market is placed by (a) Agmarknet's current reporting district (from 22 Jul 2026 Agmarknet reports
  every AP market under its current district) and/or (b) its LGD mandal (town name, spelling-tolerant, every manual
  spelling pair listed in `pipeline/master_data.py`). Archive records are joined to the same market, so old records are
  found from today's district.
* The forecast models stay on the 13 older districts. The app now picks the older area **by mandal membership** and says
  so when it is wider ("Forecast and history: the older Guntur district area").
* The model pipeline now places live records by market → LGD mandal → pre-2022 district first, then the archive's market
  list, then (corrected) `new_to_old`.

## 6. Variety restructure
Grain classes (Fine, Coarse, Medium, Common, Super Fine), grades (FAQ, Govt. Quality), processing forms (Raw, Boiled,
Sela, Broken, Tibar/Dubar/Mogra broken grades), brands (Dawat, Kohinoor, Golden …) and size/colour words (Red, Big, Bold)
are no longer presented as varieties. Related products stay separate commodities (Paddy / Rice, Cashew / Cashew Kernel,
Groundnut Pods / Kernels, Dry / Green Chilli, Coconut / Copra, Cotton / Cotton Lint). 323 labels the classifier cannot
place are marked `unresolved` and `needs_review` (mostly local names) – not guessed.

## 7. Missing or unresolved
* 14 markets without a current district: 11 urban Rythu Bazars named only by locality (C.Camp, Patamata, Lawyer pet …)
  and 3 archive-only names (Gopalavaram, Vayalapadu, Vepanjari, V.Kota Mkt.Yard) – in `master_review`.
* 1 committee unplaced (Vepanjeri: not an LGD mandal). All 15 are in `master_review` (Admin → Districts & mandis).
* **Committee list is from before Dec 2025** (191 entries; the department states 214). About 23 committees and the full
  list of 324 yards/sub-yards are not in any source we could read; market.ap.nic.in did not resolve from our
  environments. Polavaram district therefore has 0 committees in our list (its yard, Rampachodavaram, is listed).
* No verified coordinates, addresses, trading days or timings for any market (fields exist, all empty; nothing invented).
* e-NAM membership per market not loaded (33 AP e-NAM markets, list not reachable); `enam` is null = not checked.
* Telugu district names written from standard spellings, `te_checked = false` until a Telugu reader confirms.
* Arrivals, volumes, transactions and procurement: no source with AP coverage is available to us (see
  `DATA_SOURCE_REGISTRY.md`).

## 8. Data sources
| Source | Used for | Status |
|---|---|---|
| LGD (lgdirectory.gov.in) via India LGD Index API mirror | 28 districts, 688 mandals, codes | **Integrated** (files in `data/master/`) |
| LGD sub-district export (pre-2022) | mandal → 13-scheme district | **Integrated** |
| AP Agricultural Marketing Dept AMC list (republished copy) | 191 committees | **Integrated**; official site not reachable from our environments |
| Agmarknet via data.gov.in (live) + archive | market names, reporting districts, market × commodity history | **Integrated** |
| Wikipedia list of districts (citing the AP gazette) | cross-check of 28 districts, codes, HQs, mandal counts | Checked (counts match LGD) |
| Parliament answers (eparlib / rsdebate) | official counts: 318 regulated markets (2023), 33 e-NAM (2025) | Used for comparison only |
| e-NAM directory | per-market e-NAM flag | Not reachable (page failed) – **BLOCKED** |
| market.ap.nic.in (yards, Rythu Bazars) | full yard list | Not reachable (DNS) – **BLOCKED** |

## 9. Migrations and tests
Migrations (additive, no data deleted): `supabase/master_schema.sql` (applied as `master_schema`),
`supabase/variety_kinds.sql` (`variety_kinds`). Data: `pipeline/master_data.py` → `web/public/data/master.json`,
`master_full.json`, `supabase/master_data.sql` (same content as SQL), loaded with `private.master_import_*`.

Tests: `web/src/lib/geo.test.ts` (8 tests; 28 × 146 crops run against the live 146-crop index), `tests/e2e/test_master.py`
(46 checks), full regression `tests/run_baseline.sh`. Database coverage queries: `district_market_coverage` view. Results:
`TESTING_REPORT.md`.

## 10. Part 3.5B additions (18 Dec 2026)

- **Agmarknet 2.0 catalogue:** 220 Andhra markets, all matched to the directory, 0 district conflicts. Its 609 commodities were compared with the app (`commodity_catalogue`):
  - 154 map to 144 app crops;
  - 24 are Andhra candidates (processed goods, mostly last traded before 2018; kept for review, not added);
  - 68 are out of scope;
  - 363 were never seen in Andhra.
- **e-NAM:** 33 markets on e-NAM, 200 yards not on it (as of 30 Jul 2024; Lok Sabha Q.1229). Rythu Bazars: not applicable.
- **Variety labels:** 218 of 323 unresolved labels classified (rules, needs_review); 105 left. New kinds: hybrid_class, regional, season, generic.
- **Reference figures:** reconciled in MARKET_GEOGRAPHICAL_ENRICHMENT_REPORT.md §2 (committees vs notified yards vs price-reporting markets).
