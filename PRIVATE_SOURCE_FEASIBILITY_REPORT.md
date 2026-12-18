# Private source feasibility report (Part 3.5C)

## 1. Main finding
Most "private" agricultural price websites for Andhra Pradesh **republish Agmarknet / AMC rows** (NaPanta, KisanDeals,
BhumiAI, TractorJunction, Commodity Online mandi pages, even some IndiaMART pages). Adding them would duplicate the
records the app already stores from data.gov.in and would not add a single independent observation.

Genuinely independent, public, dated prices were found only for **Guntur dry chilli** (ChilliYard daily trade rates;
Gaman Impex exporter quotations) and in **news reports** (millers, private cotton traders, mango buyers). Platform
companies (Bijak, Agribazaar, Mandi Central, DeHaat, Ninjacart, Arya.ag) publish no open API or data licence that we
could find; using their data needs an agreement, which needs the owner's approval.

## 2. Provider comparison

| Provider | Category | Price type | Independent? | Geography | Commodities | Frequency | Date on page | Unit | Access | Terms / licence | Cost | Automation | Reliability seen | Decision |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Agmarknet via data.gov.in (in use) | Government API | Mandi min / max / modal | Government | 203–219 AP markets a day | 154 app commodities | Daily | arrival_date | ₹/quintal | API key | Open Government Data licence | Free | AUTOMATED | 0 × 429 in 276 requests (3.5B) | Keep as the only farmer-facing source |
| ChilliYard | Private platform | Trade rate range (market_rate_report) | Yes | Guntur (Byadagi listed, 0 rows on 18 Dec) | Dry chilli, 15 trade varieties | Daily | "Updated 18 Dec 2026" | ₹/quintal | Public page, robots allows | "All rights reserved" | Free to read | AUTOMATED, internal only | 1 run, 15/15 cards parsed; parser raises "schema change" on layout change | Use for admin comparison; ask permission before showing farmers |
| Gaman Impex | Exporter | Export quotation by grade | Yes | Guntur | Dry chilli | Daily (stated) | Filled by script | ₹/quintal and US$ | Public page, robots allows | Not stated | Free | Needs headless browser | Server HTML has no numbers | Defer; not a farm-gate price |
| Commodity Online | Redistributor + marketplace | Govt modal; seller asking | No / adverts | India | Many | Daily | Yes | Mixed | 403 bot check | Not stated | Free | BLOCKED | — | Reject |
| NaPanta / KisanDeals / BhumiAI | Redistributors | Govt modal | No | India | Many | Daily | Yes | ₹/quintal | Public pages | Not stated | Free | Possible but pointless | — | Reject (duplicates) |
| IndiaMART / TradeIndia | Marketplace | Seller asking price | Adverts | India | Kernels, crates, fruit | Irregular | Sometimes ("as of") | ₹/kg, crate, box | Public pages | Scraping restricted | Free | Not attempted | — | Reject as price; keep 1 example as advert |
| News media | Journalism | Reported trader/miller/CCI prices | Reports | AP, Telangana | Paddy, cotton, mango, chilli, cashew | Irregular | Article date | Bag, quintal, tonne | Public | Copyright (facts with link) | Free | Manual | Dates sometimes missing | Keep as `unverified_report` for admins |
| Agriwatch | Paid data | Spot prices | Yes | India | Spices, grains | Daily | Yes | ₹/quintal | Subscription | Paid licence | Paid | Not attempted | — | Owner decision |
| Bijak / Agribazaar / Mandi Central | B2B platforms | Buyer offers, mandi rates | Unknown | India | Many | Daily | In app | Mixed | Account / app | Not public | Unknown | Not attempted | — | Owner decision to contact |
| NCDEX / MCX spot, S&P Platts, AgriCensus, CMIE | Exchange / paid | Spot, export | Yes | National / export | Selected | Daily | Yes | Various | Paid | Paid licence | Paid | Not attempted | — | Owner decision |

## 3. Why nothing private reaches farmers yet
1. No private source has granted permission (PERMITTED = 0).
2. Trade rates (ChilliYard) are ranges quoted by a platform, not completed farmer sales; Agmarknet already gives Guntur
   yard min / max / modal for the same day (see REAL_WORLD_PRICE_COMPARISON_REPORT.md).
3. Telegram / WhatsApp / YouTube need explicit permission or a public, identifiable channel; none was found or joined.

## 4. AI extraction pipeline (design only; not built)
For sources that publish images, PDFs, voice or Telugu text (rate cards, mill notices, YouTube):
1. **Capture** the original (URL, file hash, retrieval time) into storage; never discard the evidence.
2. **Extract**: OCR (Tesseract with the Telugu model) for images/PDF; speech-to-text for audio; HTML parsing for pages.
3. **Parse** with fixed rules first (numbers next to ₹, "క్వింటాల్", "బస్తా", "kg"); a language model may only *label* fields
   it can point to in the text, and must return the exact span. A price without a matching span is dropped.
4. **Normalise** units only with a recorded factor from the source itself (e.g. "75 kg bag" printed in the article);
   otherwise keep the original unit and leave `price_per_quintal_*` empty.
5. **Store** into `market_observations_private` with `verification = 'unverified'`, the category, the source date and the
   evidence span. AI never fills a missing price.
6. **Review** in Admin; corroboration rule in DATA_PROVIDER_ACCESS_PLAN.md §3.
