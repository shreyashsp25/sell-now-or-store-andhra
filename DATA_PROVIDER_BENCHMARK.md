# Data provider benchmark (Part 3.5B)

Measured 18 Dec 2026, from Supabase (pg_net requests), the cloud workspace and the owner's Mac.

The live registry is the table `public.price_providers` (25 sources; Admin → "Price sources & jobs"). Every number below
comes from a request or a database query made on that day. Nothing is estimated.

## 1. Conclusion

| Question | Answer (evidence) |
|---|---|
| Primary price source | **Agmarknet through data.gov.in stays primary for every commodity.** It is the only source that is permitted, machine-readable and reachable, and that reports Andhra mandi prices daily. |
| Does any other source give *independent* Andhra mandi prices? | **No accessible source did on 18 Dec 2026.** e-NAM markets also report to Agmarknet. UPAg, CEDA, NHB and the commercial resellers redistribute Agmarknet. The AP Marketing Department and Rythu Bazar systems were unreachable. |
| Was Agmarknet "the limitation"? | **Partly.** Before 22 Jul 2026, data.gov.in served only 20–60 Andhra markets a day (re-queried on 18 Dec: same counts). Since then it serves 203–219 a day. Most of the missing variety prices were **our** problems (§3 of AGRICULTURAL_PRICE_COVERAGE_REPORT.md): only half of the history summary was loaded, coverage was not refreshed, and some reads were cut at 1,000 rows. |
| What would add genuinely new observations | Agmarknet 2.0 reports (CAPTCHA), CEDA API (owner registration, non-commercial terms), e-NAM trade data (SFAC agreement), an AP Marketing Department feed (site down). Each is BLOCKED or NEEDS CREDENTIALS. |

## 2. Benchmark table (accessible sources, equal windows, Andhra Pradesh)

| Measure | Agmarknet via data.gov.in (current + variety-wise) | Agmarknet 2.0 public catalogue | Agmarknet archive (project dataset) |
|---|---|---|---|
| Access | REST, free key, 5,000 rows a page | REST, no key | Parquet in the repository, published as JSON |
| Status | **Operational** | Operational (master data only) | Operational (history only) |
| Andhra districts | 28 current names (since 22 Jul 2026) | 28 | 16 historical names |
| Markets | 224 in 2026; 203 today; 217 in 7 days | 220 listed | 267 |
| Commodities | 59 in 2026; 42 today | 609 (all India) | 204 |
| Variety names | 154 in 2026 | 2,153 official names (all India) | 1,031 commodity–variety names |
| Grades | yes (FAQ, Local, Grade Range-1/2/3 …) | 17 | yes |
| Rows today / previous day | 308 / 308 (18 / 17 Dec, after late reports) | — | — |
| Last 7 / 30 / 90 / 365 days | 2,052 / 8,013 / 24,195 / 52,912 rows (mandi_prices, 18 Dec; 365 days includes backfilled 2025 rows) | — | ends 20 Apr 2026 |
| History depth (Andhra) | Since 2001, but 20–60 markets a day from 2018 to 21 Jul 2026 | — | 2001-03-07 → 2026-04-20, 1,858,510 rows |
| Latest observation | 2026-12-18 | — | 2026-04-20 |
| Missing variety | 0 % (blank variety never seen in 47,519 rows) | — | 0 % |
| "Other / General / Local" variety | 13,198 of 52,211 rows dated 2026 (25.3 %) | — | — |
| Invalid price (≤ 0, or no modal) | Rejected at ingestion; logged per request (`fetch_log.rejected`) | — | removed in the archive |
| Duplicates | 15 of 1,740 records (0.86 %): the same quote published under both old and new district names, identical prices | — | 0 |
| Missing unit | 0 (Rs per quintal for every row) | — | 0 |
| Publication time | Not provided by the API (observation date only) | — | — |
| Response time | Not measurable through pg_net (the queue records only arrival); 0 failed fetches in 7 days | not measured | — |
| Rate limit | Not published; 0 HTTP 429 in 276 requests logged on 18 Dec; 0 failed fetches in 7 days | Not published | — |
| Independent of others | Origin of every observation | Same system (catalogue) | Same records (identical day counts on 2016-06-15: 452, 2019-06-14: 59, 2022-06-15: 52, 2024-06-14: 48) |

## 3. Every source investigated (25)

| Source | Reached? | What it offers | Independent? | Status / requirement |
|---|---|---|---|---|
| Agmarknet via data.gov.in | yes | Daily min/max/modal by market, variety, grade | origin | **Operational, primary** |
| Same feed, all states | yes | Neighbouring-state references (Telangana, Karnataka, Tamil Nadu, Odisha, Chhattisgarh) | same origin | Operational (labelled references) |
| Agmarknet 2.0 catalogue API | yes | 609 commodities, 2,153 varieties, 17 grades, 4,179 markets | same system | Operational (master data, weekly) |
| Agmarknet 2.0 price/arrival reports | API answers TOKEN_OR_CAPTCHA_REQUIRED | Full history, **arrivals** | origin | **BLOCKED**: needs an authorised token from DMI/NIC (no CAPTCHA bypass) |
| Agmarknet archive (repository) | yes | 2001–Apr 2026 | copy of data.gov.in | Operational (history summary) |
| e-NAM dashboard | page yes; data requests HTTP 500 | Lot-level auction prices of 33 Andhra e-NAM mandis | partly (e-NAM markets also report to Agmarknet) | **BLOCKED**: SFAC data agreement |
| UPAg data-share API | OpenAPI yes; data needs login | Agmarknet mandi prices, estimates | redistributes Agmarknet | **NEEDS CREDENTIALS** (OAuth login from DA&FW) |
| CEDA Agri Market API (Ashoka) | site/API docs | Agmarknet portal history (2001 onwards) | redistributes Agmarknet | **NEEDS CREDENTIALS** (e-mail OTP key; non-commercial only) |
| AP Agricultural Marketing Dept (market.ap.nic.in) | DNS fails everywhere | Daily commodity/market reports | origin for AP | **NOT REACHABLE** |
| AP Rythu Bazar system (183.82.5.184/rbzap) | timeout | Rythu Bazar (retail) prices | origin | **NOT REACHABLE**; retail category in any case |
| District sites (e.g. westgodavari.ap.gov.in) | yes | AMC contacts, counts (217 AMCs, 324 yards) | — | Reference only |
| Lok Sabha / Rajya Sabha answers | yes | e-NAM list (33), regulated markets (318 in 2023) | — | Used for e-NAM flags |
| Dept of Consumer Affairs price monitoring | yes | Retail / city-wholesale prices of 22 essentials | origin (different category) | Planned; never shown as mandi prices |
| Spices Board daily prices | yes | Cardamom / pepper auctions | origin | Rejected: no Andhra chilli or turmeric markets |
| Coconut Development Board | yes | Weekly copra / coconut prices | origin | Planned (copra is already in Agmarknet) |
| DCCD (cashew) | TLS error | — | — | Not reachable; no price feed found |
| Tobacco Board | yes | Auction averages | origin | Planned (tobacco is not an app crop) |
| Cotton Corporation of India | yes | MSP procurement | origin (procurement) | Rejected for mandi prices (procurement category) |
| National Horticulture Board | yes | Market reports | from Agmarknet | Rejected (copy) |
| Telangana / Tamil Nadu / Odisha portals | DNS fails | State mandi reports | report to Agmarknet | Not reachable; covered as labelled references |
| Karnataka KRAMA | yes (HTML) | Karnataka mandi reports | reports to Agmarknet | Planned (references only) |
| NCDEX / MCX | site yes | Futures / spot | — | NEEDS a paid licence; not a mandi price |
| Commercial resellers | sites yes | Agmarknet / e-NAM resold | copies | Not purchased (needs the owner's approval) |
| LGD mirror | yes | Districts, mandals | — | Operational (master data) |
| OpenStreetMap Nominatim | yes (Overpass busy, 502) | Market location candidates | — | Operational (candidates only, admin verifies) |
| ANGRAU / ICAR variety pages | yes | Variety identities (BPT 5204 = Samba Mahsuri; Sona Mahsuri = BPT 3291) | — | Operational (reference) |
| Farmers' and FPOs' own reports | in app | Actual sale prices | origin (community) | Operational, 0 reports so far; separate category |

**Totals:** 25 sources investigated. 19 reachable. 8 integrated:
- 3 Agmarknet routes;
- the archive;
- LGD;
- OSM candidates;
- ANGRAU references;
- farmer reports.

Verified-operational price providers: 1 origin, Agmarknet (its current, history and all-India routes plus the archive). Independent underlying price sources with data: **1**, Agmarknet. Farmer reports are a second independent source but have 0 rows yet. 4 blocked, 4 needing credentials or payment, 4 not reachable.

## 4. Additional observations each provider contributed (18 Dec 2026)

| Provider | New rows stored | Notes |
|---|---|---|
| data.gov.in variety-wise resource, 10-year backfill (so far) | 13,003 rows for 267 days (2025-07-28 … 2026-04-20); 0 failed requests | Continues automatically: 3,138 days left |
| Agmarknet archive summary | 12,045 summary rows = 1,858,510 historical observations, now queryable (6,000 before) | Same records as data.gov.in; history, not current prices |
| Agmarknet 2.0 catalogue | 0 prices; 220 Andhra markets (all already in the directory), 609 commodities, 2,153 varieties | Master data |
| All other sources | 0 | Blocked / credentials / not reachable / not mandi prices |
