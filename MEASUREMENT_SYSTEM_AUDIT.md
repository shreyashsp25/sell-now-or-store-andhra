# Measurement system audit (Part 3.5C.1, 19 Dec 2026)

## 1. Two independent units
| Concept | Where it is chosen | Stored as | Used for |
|---|---|---|---|
| **Price display unit** ("Show the price per") | `UnitPicker` | `selection.units[crop] = {u, kg?}` | Showing prices only (₹ per kg / quintal / tonne / 80 kg bag / crate ...) |
| **Quantity unit** ("How much crop do you have?") | `QtyPicker` (new) | `selection.qtyBy[crop] = {n, u, kg?, tareKg?, lots?, looseKg?}`; package weights in `selection.packKg[crop][unit]` | Every total: value, advice gain, storage bill, best mandi, nearby mandi, saved advice, calculator |

Changing the price unit never touches `qtyBy`. Changing the quantity unit converts the amount so the physical quantity
stays the same (60 quintals → 75 bags of 80 kg → 6,000 kg). The older single `selection.qty` (quintals) is still read
as a fallback, so nobody loses their setting.

## 2. One engine (`web/src/lib/quantity.ts`)
- Canonical forms, never mixed: weight in whole **grams**; count in **pieces**; volume in **millilitres**.
- Packages (bag, sack, gunny, crate, box, carton, basket, bale, package) become weight only with a net weight per
  package: chosen by the farmer, remembered per crop, or a sourced size (Paddy 80 kg bag hint, verified `unit_rules`).
  Unknown → "Choose the weight of one bag to work out the money", no number at all.
- Count units (piece, dozen, hundred, thousand) stay counts; they become weight only with a weight per unit the farmer
  gives. Volume (ml, litre, kilolitre) never becomes weight.
- Advanced (folded): gross weight with empty-bag (tare) weight taken off each package, more packages of other weights,
  loose crop.
- Money: `valueRs(perQuintal, grams)` = (integer paise per quintal × grams) / 100,000 with BigInt, rounded once to the
  paisa. No intermediate rounding; display rounding only.
- Same physical quantity in quintals (`qtyQuintals`) is what the existing per-quintal advice multiplies by, so the
  forecasting models and their inputs are unchanged (models work per quintal and never see the quantity).

## 3. Hardcoded quantity assumptions found and corrected
| # | Place | Assumption | Correction |
|---|---|---|---|
| 1 | `pages/Today.tsx` quantity input | Always quintals (`Stepper … unit="quintals"`, integer only) | `QtyPicker`: amount + own unit, decimals, weight per package |
| 2 | Today advice sentence | `gainPerQ * qty` with qty in quintals | `gainPerQ * qtyQ` (canonical); "per quintal" wording while the weight is unknown |
| 3 | Today scale picture (Tarazu) | `P * qty` | `P * qtyQ`; hidden while the weight is unknown |
| 4 | Advice header | "{qty} quintals" | The farmer's own words ("25 bags of 80 kg") |
| 5 | "Better mandi nearby" note | "your {qty} quintals" | Farmer's words; total from `qtyQ` |
| 6 | Best mandi card | `qtyQ` = quintals, subtitle "for {qty} quintals" | Canonical quintals, farmer's words, message when the weight is unknown |
| 7 | Details: three ways | `gainPerQ * qty` | `qtyQ` or per quintal |
| 8 | Money bill | `receipt(P, qty)`; "crop left" printed as quintals with no unit | `qtyQ`; crop left shown in kg |
| 9 | Saved advice | only `quantity_q` | `quantity_q` (canonical) + new `quantity_entry` jsonb (as entered) |
| 10 | Records (history) | "{quantity_q} quintals" | "25 bags of 80 kg (20 quintals)" when the entry is stored |
| 11 | Calculator (`pages/Calc.tsx`) | First bag line pre-filled from the **price** unit's bag weight | Pre-filled from the farmer's quantity entry (packages, lots, tare, loose kg) |
| 12 | Question box (`lib/ask.ts`) | Its own kg table for conversions | Uses `units.convertPrice` and `quantity.convertEntry` |
| 13 | Variety lines (`VarietyPicker.tierLine`) | Price per quintal printed with no unit beside a converted price | Shown in the chosen price unit, unit named ("₹4,800 / 80 kg bag") |
| 14 | Price finder | Always "per quintal" | Chosen price unit, unit named |
| 15 | "All varieties together" line | "/ q" in the text | Unit supplied by the formatter |

## 4. Screenshot discrepancies (reproduced on the live site before the change)
| | Finding | Cause | Fix |
|---|---|---|---|
| A | Rice, Sona Masuri, 80 kg bag: "₹6,000 · last price of this variety" next to "₹6,400" per 80 kg bag (the screenshot's pair ₹3,000 / ₹5,280 is the same pattern) | Two different quotes: the variety's own old quote per **quintal** (no unit printed) and the all-varieties price converted to a bag (₹5,280 = ₹6,600/q × 0.8; ₹6,400 = ₹8,000/q × 0.8). Not a conversion error; mixed quotes and a missing unit. | Every price line is in the same unit with the unit named; the converted price says "Price of all Rice varieties together" when the variety has no price. |
| B | Eluru + Wheat showed "Weather in Visakhapatnam" | Weather used the crop's forecast area (the older district with the most price history), not the farmer's district | Weather uses the farmer's chosen district (its main older district has the weather point) and is titled with the farmer's district name; unchanged by crop or price source |
| C | "Today's price" over a 10 Dec quote on 19 Dec | Heading was fixed text | Heading from the quote's own date and place: Today's reported price / Latest available price · date (≤ 3 days) / Previous market price · date / Nearby mandi price · date / Latest available price in Andhra Pradesh / Historical reference price / Your price. The spoken line uses the same heading. |
| D | Places mixed | — | Kept apart and listed under "Show details → Where these numbers come from": your district, your mandi, price from, weather for, forecast area, your quantity (also as data attributes for tests). |

Note: the screenshots named in the request were not attached to this conversation; the cases were reproduced
on the live site instead (before/after captures in the testing report).
