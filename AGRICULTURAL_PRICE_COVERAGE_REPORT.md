# Agricultural price coverage report (Part 3.5B)

18 Dec 2026, database queries (Supabase project ynokxkmmuxvthlmzjtql).

- Administrative CSV matrices are in `reports/`:
  - `matrix_district_commodity.csv` (28 × 146 = 4,088 cells);
  - `matrix_mandi_commodity.csv` (4,111 market–crop pairs, 272 markets);
  - `matrix_commodity_variety.csv` (743 entries);
  - `rice_catalogue_entries.csv`.
- The provider matrix is §4 of DATA_PROVIDER_BENCHMARK.md.
- None of this is shown to farmers.

## 1. Root cause of the thin coverage (pipeline audit, source → screen)

| Point checked | Finding | Problem of | Fixed |
|---|---|---|---|
| Andhra history on data.gov.in | 20–60 markets a day before 22 Jul 2026; 203–219 after (re-queried: same counts) | **Provider** | Backfilled what exists; history beyond needs the Agmarknet 2.0 reports or CEDA (blocked / needs credentials) |
| History summary in the database | 6,000 of 12,045 rows loaded (the second SQL file was never applied; no Rice) | **Implementation** | Build publishes all 12,045 rows; the database imports and checks the count weekly. Loaded 12,045 / 12,045 |
| Coverage refresh | `refresh_coverage()` was never scheduled → statuses stale (BPT 5204 "nearby state" while reported today) | Implementation | Runs after each feed batch with changes, plus hourly; one transaction, no overlap |
| API row limit (1,000) | Alerts (`.limit(3000)` unordered), variety list, 6 Admin lists cut at 1,000 | Implementation | `crop_quotes()` (one server snapshot) and `fetchAll()` paging; tests for 0 / 1 / 999 / 1,000 / 1,001 / 2,500 / 10,001 rows and inserts during paging |
| Commodity mapping | "Jaggery" (271 rows since Mar 2026) not mapped to the crop | Implementation | Mapped; rows filled (no price changed) |
| Upsert | Revised prices overwritten without trace; unchanged rows rewritten | Implementation | `price_revisions` keeps old values; unchanged rows untouched |
| Duplicate key (no district) | Collapses only identical quotes published under the old and new district name (15 of 1,740, identical prices) | — (correct) | Unchanged; raw records keep both |
| State / district filters, date parsing, time zone | State filter "Andhra Pradesh" exact; dates DD/MM/YYYY parsed; arrival date kept (no time zone shift) | — | — |
| All-India pagination | 4 pages of 5,000 = 17,228 records; extra pages empty | — | — |
| Row-level security | Public tables read-only; raw records, logs, backfill state private | — | Verified with the anon key (17/17 checks) |
| Scheduled jobs | All succeeded; none failed in 7 days | — | — |
| Variety list in the app | Hundreds of empty rows shown | Implementation (UX) | Unpriced entries folded; search finds everything |
| ML preprocessing | Uses weekly medians from `mandi_weekly` after the archive end; backfilled older rows are not double-counted (master data reads only ≥ 21 Apr 2026) | — | Guarded |

**Answer:** Agmarknet's thin pre-July-2026 history is a real provider limit. Most of the "no price" screens, though, came from our own loading, refresh and truncation problems, which are fixed.

## 2. Before / after

| Measure | Before 3.5B | After (18 Dec 23:05 IST) |
|---|---|---|
| Official districts / districts in the app | 28 / 28 | 28 / 28 |
| Mandals | 688 | 688 |
| Market committees | 189 | 189 |
| Principal yards / sub-yards / Rythu Bazars | 231 / 2 / 39 | 231 / 2 / 39 |
| Markets in the directory / placed | 272 / 258 | 272 / 258 |
| Official Agmarknet 2.0 Andhra markets matched | — | 220 / 220 |
| Unresolved geographical records | 15 | 15 |
| Verified addresses / coordinates | 0 / 0 | 0 / 0 (2 OSM candidates awaiting review) |
| Verified e-NAM membership | 0 | 33 yes, 200 no (30 Jul 2024), 39 not applicable |
| Markets reporting in the last 7 days / today | 217 / 203 | 217 / 203 |
| Price observations stored (mandi_prices) | 47,519 (from 21 Apr 2026) | 60,522 (from 28 Jul 2025; backfill continuing to 2016) |
| Historical observations queryable | 6,000 summary rows | 12,045 summary rows = 1,858,510 observations (2001–Apr 2026) |
| App crops / with any observation | 146 / — | 146 / 146 |
| Crops with a price today / 7 / 30 days | — | 40 / 43 / 46 |
| Official Agmarknet commodities compared | — | 609: 154 already in the app (144 crops), 24 Andhra candidates (processed goods, last traded mostly before 2018), 68 out of scope (livestock, fish, wood …), 363 not seen in Andhra |
| Catalogue entries (varieties and labels) | 742 | 743 |
| Unresolved labels | 323 | 105 |
| Entries with today's / 7-day / 30-day / 90-day price | — | 85 / 97 / 108 / 129 |
| Historical-only entries | — | 568 |
| Entries with a neighbouring-state reference (30 days) | — | 136 |
| Entries with no genuine observation | 608 "not found" | 23 |
| Districts with a current price (any crop) / with history | — | 28 / 28 |
| District × crop cells current / live older / historical only / none | — | 153 / 74 / 1,075 / 2,786 |
| Providers investigated / reachable / integrated / independent price sources with data | 1 | 25 / 19 / 8 / 1 |
| Additional unique observations | — | 13,003 daily rows (backfill so far) + 6,045 summary rows (≈ 1.0 M observations) newly queryable |

## 3. Price levels shown to farmers

`public.price_discovery(crop, variety, district, mandi)` returns the best quote at each level, separately:

| Level | Meaning | Window |
|---|---|---|
| A | Current local: chosen mandi (or district) | ≤ 3 days |
| B | Recent local: chosen district | ≤ 365 days |
| C | Nearby: district sharing a former district | ≤ 30 days |
| D | Regional: elsewhere in Andhra, else a neighbouring state | ≤ 30 days |
| E | National beyond the neighbours | not collected (always empty) |
| F | Historical: last Andhra quote on any date, or the same month of an earlier season | any date |
| G | Model estimate | only through the existing validated district forecasts in the app |
| H | All varieties together | 7 days; always shown apart, as "not this variety" |
| I | Nothing found | — |

**Each quote carries its window:** today / 1 / 3 / 7 / 14 / 30 / 60 / 90 / 180 / 365 days / older.

**Speed:** 0.33 s for Paddy, after fixing a version that took 8.1 s.

**Tested on the live site:**
- Sona Masuri in Guntur → level D, Karnataka (Chintamani), labelled "not local".
- BPT 5204 in Visakhapatnam → today's local price, no finder card.
- Basmati-370 → level F, Kovvur, 17 Oct 2003, labelled old.
- An unknown variety → I.
