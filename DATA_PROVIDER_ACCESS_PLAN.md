# Data provider access plan (Part 3.5C)

Every step below that contacts an organisation, creates an account, accepts terms or costs money **needs the owner's
approval in chat first**. Nothing here has been done.

## 1. Requests worth making (owner to approve)

| Provider | Ask for | Why | Effort |
|---|---|---|---|
| ChilliYard | Written permission to show their daily Guntur trade ranges, with attribution, in the app | Only independent daily Teja / 341 / 334 price found; connector already built and running internally | Email via their contact page |
| Gaman Impex | Permission plus a plain data endpoint (JSON/CSV) | Grade-wise chilli quotes; page is script-filled | Email |
| Bijak / Agribazaar | Data-sharing terms for AP buyer offers | Buyer-side prices by variety | Partnership request |
| Agriwatch | Price of a subscription covering Guntur chilli, Nizamabad/Duggirala turmeric | Independent spot prices | Quote request |
| AP Marketing Department / AMCs | Variety-level daily arrivals and prices (e.g. BPT 5204, Teja) behind the Agmarknet rows | Fixes the real gap: variety names | Letter / RTI-style request |

## 2. Direct farmer and trader collection (reuses Part 3.5B contributions)
`public.price_reports` already holds: crop, variety, grade, quantity, bag weight, commission, deductions, transport, net
price, source type, consent time, optional receipt, duplicate and suspicious checks, retention date; a public aggregate
appears only when 3 or more reporters agree (`farmer_price_aggregate`). It is switched off (`contributions_v2 = 'off'`)
until there is a field pilot. Plan: trusted FPO / Rythu Bharosa Kendra volunteers, receipt photo required for
"verified_farmer_sale", admin review in Admin → Reports.

## 3. Verification framework
| Level | Rule |
|---|---|
| unverified | Default for every private row. |
| corroborated | Same commodity, variety, market and date (± 1 day) within 15% from a second **independent** source (a redistributor of Agmarknet does not count). |
| verified | A completed transaction with evidence: receipt, auction slip, or the provider's signed data feed under agreement. |
| rejected | Wrong unit, advert, retail, impossible value, or source withdrew it. |

Rules: categories are never merged; a seller asking price, retail price or export quote can never become a farm-gate
price; no confidence percentage is shown unless it comes from a tested model; external text is data, not instructions.

## 4. Telegram, WhatsApp, YouTube
Only public channels the owner approves, read without joining private groups; each message stored with its link and time
as `unverified_report`. No messages are sent.
