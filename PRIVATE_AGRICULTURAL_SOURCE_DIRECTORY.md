# Private agricultural source directory (Part 3.5C)

Researched 18–19 Dec 2026 with web search (English, Telugu, Hindi and Marathi results appeared) and with single, polite
requests from the database (`pg_net`, User-Agent `MandiDeskAP/1.0 (+repo URL)`) to robots.txt and one price page per site.
No account was created, nothing was bought, no organisation was contacted, and no private group was joined.

Stage words (stored in `price_providers.stage`):
**DISCOVERED** found and described · **ACCESSIBLE** a request was answered and the content inspected · **PERMITTED** terms
or the owner allow our use · **CONNECTED** a connector exists · **TESTED** the connector parsed a real response ·
**AUTOMATED** scheduled and logged · **BLOCKED** refused (bot check, CAPTCHA, login, error).

Independence (stored in `price_providers.independence`): **independent** (own observations) · **redistributes_government**
(the same Agmarknet / AMC rows the app already stores) · **advertisements** (seller asking prices) · **news_reports**
(journalist-reported prices) · **government** · **unknown**.

## 1. Sources examined

| Source | What it publishes | Independence | Access found | Stage | Notes |
|---|---|---|---|---|---|
| ChilliYard (chilliyard.in) | Daily Guntur and Byadagi chilli rates by trade variety, From–To per quintal, "Updated <date>" | independent | robots.txt allows the prices page; HTTP 200, server-rendered | **AUTOMATED** (internal only) | Footer: "Copyright, All rights reserved". Stored admin-only, `display_allowed = false`. 15 Guntur rows for 18 Dec 2026 parsed. |
| Gaman Impex (gamanimpex.com) | Exporter's "Live Chilli Price List", Teja S17 / 334 / Byadgi 5531-668 / 341 / DD / Armoor × Medium / Best / Deluxe, INR and USD | independent (exporter quotation) | robots.txt `Allow: /`; HTTP 200 but the table is filled by page script ("Updated on —" in the server HTML) | ACCESSIBLE | Would need a browser renderer. Page note: "Prices are indicative and subject to quality, stem condition, moisture content". Export quotation, not farm gate. |
| GunturMirchi.in | Chilli trade site | unknown | robots.txt disallows only /cgi-bin; home page HTTP 200 | ACCESSIBLE | No dated price table found in the server HTML. |
| Commodity Online | (a) mandi price pages, (b) marketplace seller listings with KYC labels | (a) redistributes_government (b) advertisements | robots.txt and pages answered 403 "Just a moment..." (bot check) | **BLOCKED** | Mandi rows repeat Agmarknet (e.g. Palasa cashew "320 Counts", Repalli paddy "B.T."), which the app already has. |
| NaPanta | AMC / Agmarknet rows, Telugu app | redistributes_government | robots.txt request answered 400 | ACCESSIBLE (rejected) | Pages say "As per AMC" and "updated hourly from AgMarkNet". No new observations. |
| KisanDeals | APMC rows, Telugu pages | redistributes_government | robots.txt allows public pages | ACCESSIBLE (rejected) | Same records. |
| BhumiAI | Mandi prices | redistributes_government | robots.txt `Allow: /` | ACCESSIBLE (rejected) | States "as published in the Agmarknet daily feed". |
| TractorJunction, commoditymarketlive | Mandi prices | redistributes_government | not requested | DISCOVERED (rejected) | Agmarknet mirrors. |
| IndiaMART / TradeIndia | Seller listings: cashew kernels, tomato crates/boxes, mango per kg | advertisements | search results only | DISCOVERED (rejected as a price source) | Asking prices with MOQ, retail or processed form. One IndiaMART page itself shows "Source: Agmarknet". Never a farmer sale price. |
| News media (Hans India, Telangana Today, FreshPlaza, indiaseatradenews, South First, ap7am) | Dated reports of trader/miller/CCI prices | news_reports | public articles | DISCOVERED | Useful for admin comparison; stored as `unverified_report` / `private_trader_buying_quotation` with link. |
| Sansad (Lok Sabha papers) | Statements quoting chilli prices | government (statements) | public PDF | DISCOVERED | Statements are not observations; not stored as prices. |
| PJTAU Agricultural Market Intelligence Centre | Monthly outlooks (e.g. Turmeric Jan 2026) citing Agriwatch and Nizamabad prices | government research | public PDF | DISCOVERED | Monthly; good for context, not daily prices. |
| Agriwatch | Paid spot price reports | independent | subscription | DISCOVERED (needs owner decision) | Cited by PJTAU. Paid: not purchased. |
| Bijak | B2B app: mandi rates, buyer lists | unknown | app with account | DISCOVERED | No public API or data licence found. Contact needs owner approval. |
| Agribazaar | Mandi Bhav, e-Mandi auctions | unknown | app / web with account | DISCOVERED | No public API found. |
| Mandi Central | Procurement company rates | unknown | app only | DISCOVERED | Not examined further. |
| DeHaat, Ninjacart, Arya.ag, BigHaat, Gramophone, AgriCentral, BigMint | Input / supply-chain platforms; BigMint is a paid metals/agri price service | unknown | not examined beyond search | DISCOVERED | No public price feed found in search results this phase. |
| S&P Platts rice, AgriCensus, CMIE, NCDEX spot (via CEIC) | Paid market data | independent / exchange | paid | DISCOVERED | Paid; owner decision. |
| Telugu YouTube market channels | Daily spoken rates | unknown | searches returned only NaPanta pages | DISCOVERED (none usable) | Not transcribed: no permitted, identifiable channel found. |
| Telegram / WhatsApp groups | Trader rate messages | unknown | not joined | NOT ACCESSED | Rule: no private groups without permission. One search found no public chilli rate channel. |

## 2. Counts (from `public.price_providers` on 19 Dec 2026, all 37 provider rows)

| Stage | Providers |
|---|---|
| AUTOMATED | 7 (Agmarknet current, all-India, history archive, Agmarknet 2.0 catalogue, LGD, OSM Nominatim, **ChilliYard**) |
| ACCESSIBLE | 8 |
| DISCOVERED | 15 |
| BLOCKED | 7 |
| PERMITTED | 0 private sources (no private source has granted use; ChilliYard rows stay internal) |

Private / non-government sources examined this phase: 23 named entries in §1 (some grouped). Independent ones with a
public dated price: **ChilliYard** (connected), **Gaman Impex** (needs a renderer), news reports (manual).
