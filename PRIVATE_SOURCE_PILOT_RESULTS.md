# Private source pilot results (Part 3.5C)

Store: `public.market_observations_private` (admin-only by RLS; `anon` gets "permission denied", checked 19 Dec 2026).
Nothing in it feeds `mandi_prices`, farmer screens, revenue, alerts, rankings, best mandi or sell/hold.

## 1. What is stored (19 Dec 2026, 00:00 IST)

| Provider | Rows | Category | Transaction status | Verification | Dates |
|---|---|---|---|---|---|
| chilliyard | 15 | market_rate_report | market_report | unverified | 18 Dec 2026 (page "Updated 18 Dec 2026") |
| news_media | 4 | private_trader_buying_quotation (2), msp (1), unverified_report (1) | news_report | unverified | 22 Oct 2026 (2); 2 FreshPlaza mango articles without a printed date (`observed_date` empty, note kept) |
| indiamart | 1 | seller_asking_price | advertisement | unverified | "as of 23 Feb 2026" |
| **Total** | **20** | | | 0 verified | |

Each row keeps: source URL, retrieval time, the source's own date (or an explicit note that none was printed), commodity,
variety as printed, location, original unit and unit weight, the price as printed, a per-quintal figure only where the unit
weight is printed (quintal, kg, tonne), product form, buyer/seller side, and the exact words it was read from.

## 2. The ChilliYard connector (only automated private source)
- `private.queue_chilliyard()` requests the page once a day (cron `private-chilliyard`, 06:45 UTC = 12:15 IST).
- `private.process_responses()` hands the page to `private.ingest_chilliyard(html)`, which reads the "Updated <date>"
  line, each market section and each card's From / To. It raises `schema change: ...` (logged in `private.fetch_log`) if
  the date or a card's numbers are missing, and never guesses.
- Duplicate protection: `dedupe_hash` (date, market, variety, from, to). A second run of the same page added 0 rows.
- Verified run: `fetch_log` id 949, 18 Dec 2026 18:26 UTC, HTTP 200, 15 rows; 15 cards on the page.
- Two parser defects were found and fixed during testing (market heading contains an icon; a greedy regular expression
  merged cards: "2043 30000-20000"). The wrong row was deleted and the parser now splits per card.

## 3. Pilot for 10 commodities: outcome

| Commodity | Independent dated price found | Stored | Status |
|---|---|---|---|
| BPT 5204 paddy | News only (miller bag prices, variety not named, about 8 months old) | No (URL of the exact article not retained this session) | PARTIAL |
| Sona Masuri rice | Retail cap only | No | NOT APPLICABLE (retail) |
| Raw cashew | Farmer demand in news, Agmarknet-mirrored rows | No | PARTIAL |
| Teja chilli | ChilliYard daily | 15 rows (incl. Teja S17, Teja Fatki) | PASS (internal) |
| Tomato | Seller adverts only | No | REJECTED (adverts) |
| Banganapalli mango | News (2) + advert (1) | 3 rows | PASS (unverified, out of season) |
| Cotton | News (Telangana, 22 Oct 2026) | 2 rows | PASS (unverified) |
| Turmeric | Monthly research outlook | No | PARTIAL |
| Maize | None | No | NONE FOUND |
| Groundnut | None | No | NONE FOUND |

No pilot result was invented: commodities without a source show "none found".
