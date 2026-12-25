# Five-user review: 79 issues and what was done (24 Dec 2026)

Source: "Mandi Desk: issues found by five users" (PDF, 79 issues). Status words follow CLAUDE.md:
PASS (fixed and tested), PARTIAL (fixed in part; the rest is written down), BLOCKED (needs something we do not have).
"Tested" means a browser test (tests/e2e) or a unit test (web/src/lib/*.test.ts) checks it; the test name is given where one exists.

## Money-critical (1 to 8)

| # | Issue | What changed | Status |
|---|---|---|---|
| 1 | An offer ₹7,000 below the mandi price still said "Sell now" | The offer is compared with the mandi price. If it is lower by ₹50 or 3% (whichever is more), the headline says "Ask for more first" (amber stamp) with the gap in rupees | PASS |
| 2 | 2017 prices shown without the year | Every date shows its year unless it is within about 10 months. Prices older than one year are never shown as a price, only "the last report was on 12 Mar 2017: too old to use" | PASS (test_catalogue) |
| 3 | Old and new district names contradicted each other | Places use the current 28 districts. A forecast made for an older district is labelled "for the older Guntur area" | PASS (test_master) |
| 4 | "Better price" pointed to the same mandi, a different quality | The best-mandi card only compares the same variety, never the farmer's own mandi, and says when only other varieties are priced | PASS (test_variety) |
| 5 | Advice almost always "Sell now" | The advice still comes from tested models (no change to the rule). Each result now says the price at which storing would pay ("Storing pays only if the price reaches ₹X by March") and, when the test showed storing rarely paid, says so | PASS (test_ask, test_journeys) |
| 6 | Advice shown before quantity and money timing were answered | The advice waits. Until both are answered, a card asks "How much do you have?" and "When do you need the money?" | PASS (e2e2, test_guest, test_storage) |
| 7 | Minus quantity accepted | The minus key is blocked; a pasted minus number shows "Quantity cannot be below zero" and is not used. An emptied box means no amount | PASS (test_quantity, test_guest) |
| 8 | Distances far too short (district centres) | Each mandi has its own map point where one is known: 223 of 272 mandis (25 Dec: wrong points corrected, see KNOWN_ISSUES) (OpenStreetMap / Wikidata / GeoNames, sources in data/master/market_places.csv). Road distance = straight line x 1.3, labelled "about". The other 49 fall back to their district centre and say "distance between district centres" | PARTIAL: 49 mandis without a point |

## Farmer screens (9 to 31)

| # | Issue | What changed | Status |
|---|---|---|---|
| 9 | Answer hidden far down | A returning farmer sees crop, place and variety as one short line ("Change"), so the answer is near the top | PASS (layout, test_master) |
| 10 | Page jumped to the offer box | The offer box only takes focus when the farmer taps it | PASS |
| 11 | No local price meant no help | Names the nearest mandi with a price this week (km) and offers "Use its price for advice" | PASS (test_master) |
| 12 | MSP far from the price | One MSP line right under the price, with the gap in rupees | PASS (e2e2, test_guest) |
| 13 | Nearby mandis and price alert in three places | Shortcut chips and the second "better nearby" box removed; one best-mandi card, one alert card | PASS |
| 14 | Tomato needed a decision | Perishable crops get "Sell this week" plus the best mandi and its distance | PASS |
| 15 | Saved calculations were a dead end for farmers | "Save" on the advice; opening it from Saved restores crop, place, amount and timing | PASS |
| 16 | Charts without words | Each chart starts with one sentence ("Up ₹300 in 3 months"); the chart is behind "See chart" | PASS |
| 17 | Best-month colours backwards | Best months green, worst brown, written out: "Best: Nov, Dec, Oct" with rupees | PASS |
| 18 | Exam language ("8 in 10", SHAP) | Test scores, ranges and "what moved it" are under "For experts"; the word SHAP is gone | PASS (test_short) |
| 19 | Percent everywhere | Farmer screens use rupees and kilos; per cent only remains under "For experts" | PASS (test_outlook, test_picker) |
| 20 | "No forecast" shown as a result | No card when nothing passed the test | PASS (test_short) |
| 21 | "Sell now" stamp in red | Green; warnings amber | PASS |
| 22 | LED strip distracted | Only the chosen crops, titled "Last mandi report", "no change" instead of ▲0.0% | PASS (test_board) |
| 23 | 146 crops, 92 with no recent price | Crops with no price in a year are under "Old prices (no report in a year)" | PASS (test_catalogue) |
| 24 | Duplicate-looking crops | Kept separate (mandis report them separately) with a note: "Dry Chillies and Red Chilli are reported separately" | PASS |
| 25 | Varieties with only old prices | Folded with the unpriced ones under "Varieties with no price in the last year". Photos of varieties: none we may use | PARTIAL: no photos |
| 26 | Too many units | Main list: bags, quintals, kg, tonnes (bags first, the default); the rest under "Other units" | PASS (test_quantity) |
| 27 | Wrong instruction text | Rewritten ("Type how much you have, then pick bags, quintals, kg or tonnes") | PASS |
| 28 | Storage cost unclear | Loss shown in kg of the farmer's crop, rent per quintal and for all of it, interest explained | PASS (test_picker) |
| 29 | Farmer picks 3 months, scale compared 4 weeks | The scale compares the chosen time | PASS |
| 30 | "Use mandi price" had no undo | Button to go back to the mandi price | PASS |
| 31 | Old and new district names mixed | Current names everywhere; old names only as "older X area" | PASS (test_names) |

## Telugu and reading (32 to 39)

| # | Issue | What changed | Status |
|---|---|---|---|
| 32 | Mandi names in English in Telugu mode | 257 of 272 mandis have a Telugu name: 150 from Wikidata, 107 standard town spellings written by us (marked "manual", to be checked by a Telugu reader). 2 are letter-by-letter. 13 Rythu Bazars named after English landmarks or initials keep the English name | PARTIAL: 107 unchecked, 13 English |
| 33 | Leftover English | Fixed on all screens found (business, alerts, saved items, units). 595 mandi variety names still have no Telugu name (Known issue 3) | PARTIAL |
| 34 | Business screens less translated | All business texts translated; mandi names, dates and built-in product names in Telugu | PASS (test_roles) |
| 35 | Saved words did not switch language | Built-in product and cost names switch with the language | PASS |
| 36 | Icons touched Telugu labels | Taller tabs and more line space in Telugu | PASS (overlap checks in every suite) |
| 37 | Header wrap; bigger text | Header wraps; Me → three text sizes (normal, big, very big) | PASS |
| 38 | Pale small notes | Darker note colour, at least 14 px | PASS |
| 39 | Several words for one idea | One word per idea (e.g. alerts are always "హెచ్చరిక") | PASS |

## Mill (40 to 50)

| # | Issue | What changed | Status |
|---|---|---|---|
| 40 | No warning when costs are missing | "Costs not entered: the margin is too high" | PASS |
| 41 | No filled example | "Fill an example" for rice: FCI's 67% outturn and the area's middle price (both named) | PASS (rice only; other crops have no official outturn) |
| 42 | Order | Setup, then prices, then result | PASS |
| 43 | Price list not sortable | Cheapest / highest, nearest, newest | PASS |
| 44 | No mill location | "Where is your mill?" district; distances from there | PASS |
| 45 | Alert "now" used the highest price | Uses the middle of the area's fresh prices | PASS |
| 46 | Empty "Buy now or wait?" | Hidden when there is no tested forecast | PASS |
| 47 | Tabs forgot the crop | One crop across all tabs | PASS (test_roles) |
| 48 | Stock below zero | Warns before taking out more than is in stock | PASS |
| 49 | Stock not linked to buying; no edit | "Add to stock" from the calculator; entries can be edited | PASS |
| 50 | Unexplained words | Short help under each term (outturn, by-product, etc.) | PASS |

## Trader (51 to 58)

| # | Issue | What changed | Status |
|---|---|---|---|
| 51 | Trophy ignored transport | No winner until every route has a transport cost | PASS (test_roles) |
| 52 | Routes showed no km or margin | Each route: km and margin left | PASS |
| 53 | Tap a route to fill the form | Done | PASS |
| 54 | Distance contradiction | One distance rule everywhere (mandi points, x 1.3) | PASS |
| 55 | Variety mismatch | Warning when the two ends are different varieties | PASS |
| 56 | Commission and fee | Boxes for commission % and market fee % per side | PASS |
| 57 | Two empty sections | Hidden when empty | PASS |
| 58 | No Alerts tab | Alerts tab added for traders | PASS (test_roles) |

## Buyer (59 to 64)

| # | Issue | What changed | Status |
|---|---|---|---|
| 59 | Nobody to buy from | The app has no buyer-seller marketplace; the role is explained as "compare mandi prices before buying", and verified offers are linked | BLOCKED: marketplace not built |
| 60 | Roles not explained | One line under each role | PASS |
| 61 | No delivery place | "Deliver to" district | PASS |
| 62 | Trophy | Same rule as traders | PASS |
| 63 | Verified offers unexplained | Count and explanation; "Post my offer" | PASS |
| 64 | No variety filter | Added | PASS |

## FPO (65 to 71)

| # | Issue | What changed | Status |
|---|---|---|---|
| 65 | "unit_sack" shown | Proper label | PASS |
| 66 | Wrong error | Each error names the missing field (name, quantity, bag weight, phone) | PASS (test_roles) |
| 67 | Crop not shown on Members | Shown, with a crop picker | PASS (test_roles) |
| 68 | No phone or village; no member list | Phone (10 digits) and village saved; past members suggested | PASS |
| 69 | No edit or import | Edit; import from CSV | PASS |
| 70 | Sign-in only after the first entry | Sign-in offered before the first entry; the form also works without an account, kept on the phone (25 Dec) | PASS (test_roles) |
| 71 | No Markets tab | Added | PASS (test_roles) |

## Questions, alerts, login (72 to 79)

| # | Issue | What changed | Status |
|---|---|---|---|
| 72 | A question changed the crop | Answers no longer change the selection; links do, when tapped | PASS (test_ask) |
| 73 | Mandi names in questions | "Price at Adoni mandi" answers for that mandi; unknown places say so | PASS (ask.test.ts) |
| 74 | No advice in the answer | "Should I sell?" gives the advice with its assumptions | PASS (test_ask) |
| 75 | Did not say what it cannot do | Yield and facility questions get "I can't answer that" with where to go | PASS (ask.test.ts) |
| 76 | Alerts are not real | Phone notifications (web push) work for signed-in users and can name a mandi. WhatsApp and SMS need a paid service | PARTIAL: WhatsApp/SMS BLOCKED (paid) |
| 77 | Alerts did not name a place | Each alert names its mandi or "any mandi". Found while testing: an alert saved the short name ("Adoni") while the feed says "Adoni APMC", so a mandi alert could never fire. Fixed in the app and in the background check (`push_due`, migration p7_alert_market_names); both spellings now match | PASS (test_market) |
| 78 | PIN reset risky | Admin must tick "I called the farmer back on the registered number" | PASS |
| 79 | Number not verified | SMS one-time codes are a paid service. Mitigation: PIN resets need a call back; sign-up text says the number is not checked | BLOCKED (paid) |

## Other bugs found and fixed while testing these changes
- Storage choice showed the loss 100 times too high in kg (wrong multiplier). Fixed before release.
- "Should I sell?" answer computed the storing break-even from raw storage units (₹20,960 for a ₹7,409 crop). Now uses the same storage costs as Today.
- An emptied quantity box kept the old amount (advice for 20 quintals with an empty box). Leaving the box empty now clears it.
- The paddy purchase helpline (1967) disappeared when the MSP card became one line. Back under the MSP line.
- The price "How is this worked out?" was folded twice, and the inner fold overlapped the next button. One fold now.
- Telugu text overlapped in the forecast lead lines and the role descriptions. Fixed (block lines, more line space).

## Totals

PASS 70 · PARTIAL 6 (8, 25, 32, 33, 76 and 41's rice-only example counted as PASS) · BLOCKED 2 (59, 79) plus the paid half of 76.

## Second re-test (25 Dec 2026, afternoon): 80 to 105 and what was still open

| # | Issue | What changed | Status |
|---|---|---|---|
| 104 | FPO charged a shared cost to every lot (₹3,000 paid twice) | Shared costs are entered once per crop and split over its lots by weight; the screen says each lot's share ("pays ₹500 of ₹3,000") | PASS (test_retest3, commerce.test.ts) |
| 103 | MSP message disappeared when the advice was "Store" | "Ask about MSP first" whenever the price is below MSP, whatever the advice; the advice follows "If no centre is buying:" | PASS (test_retest3) |
| 86 | Rounded price gave "₹1 below MSP" | MSP is compared with the exact mandi price; under ₹1 apart reads "the same as MSP" (Srikakulam paddy ₹2,441) | PASS (test_retest3) |
| 84 | High offer not recognised; storing valued from the offer | "₹5,000 above the mandi price: a good offer"; storing is valued from the mandi price, selling now at the offer (no change when there is no offer) | PASS (test_retest3, forecast.test.ts) |
| 105 | FPO transport "per trip" with no trips box | Transport starts as a total; any cost counted per trip / bag / day / km asks "How many?" when the screen does not know | PASS (test_retest3, commerce.test.ts) |
| 88 | One odd price won (Kakinada (Urban) ₹3,400; groundnut ₹3,800 🏆) | A price more than 35% from the middle of the fresh mandi prices is never "best" or 🏆, on Home and on the Trader, Buyer and FPO screens; it is listed with a warning | PASS (test_retest3, market.test.ts) |
| 90 | "Nearest mandi" 484 km away | Stops at about 100 km; beyond that the last local price with its date is shown first (Guntur turmeric: ₹17,575 on 17 Dec at Duggirala) | PASS (test_retest3) |
| 89 | One mandi, two prices | Every per-mandi list uses each mandi's newest report day | PASS (market.test.ts) |
| 92 | Stock "paddy" vs "Paddy" | Same item, any capital letters | PASS (test_retest3) |
| 94 | "₹₹65,888" | One ₹ | PASS |
| 96 | Stock dated in UTC | India date (UTC+5:30) everywhere a "today" is stored | PASS |
| 93 | ₹220 taken as ₹220 per quintal | "Did you mean ₹220 per kg?" with a one-tap fix; no advice on ₹220 per quintal | PASS (test_retest3) |
| 102 | Old "district centres" line, "− ₹0.35", typewriter font | Line rewritten; whole rupees; advice in the normal font | PASS |
| 100 | Alerts watched all Andhra | Alerts watch the chosen district by default, in the app and in phone notifications (`push_due`, migration p8_alert_district) | PASS (test_retest3; database dry run) |
| 98 | Buyer in Annamayya saw Singanamala's forecast | The forecast shown is for a mandi of the user's district, else the nearest within ~100 km, else none | PASS |
| 97 | "Storing has rarely paid" based on the app's choices | Uses what happened to prices: e.g. paddy kept 4 weeks in poor home storage got less than selling at once in 93 of 100 past cases | PASS |
| 99 | Ask gaps | "2 tonnes paddy how much" gives money; "will price go up" answers from the tested forecast or says there is none; a named variety (Teja) is used or said not found; weather uses the user's own district | PASS (ask.test.ts, test_retest3) |
| 101 | 33 active mandis without a location | 30 more points (spelling patterns and prefix search, each checked by hand): 253 of 272 | PARTIAL (Sullurpet, Gurazala, Yerragondapalem and a few others still without) |
| 4 | Best mandi ₹27,000 vs top ₹22,000 | Best mandi uses each mandi's day median, the number the price card shows | PASS (market.test.ts) |
| 13, 20 | Long Home, two forecasts | One forecast on the page; the mandi forecast and the longer outlook are folded under "Further ahead" | PASS |
| 18, 19 | "past years the model never saw", "8 in 10 times" | Plain words | PASS |
| 24, 25 | Twin crops not explained; "Red Top" | One line on Home naming the other name, with a button to see it; variety names stay as mandis report them | PARTIAL (variety names) |
| 31 | Old districts in Ask and Prices | Current names (Chittoor, not Chittor; "old Krishna district area" where the model is older); the district board groups by current districts, in rupees | PASS |
| 32, 36 | Telugu leftovers; text high in buttons | All 272 mandi names have Telugu (13 more written by hand); chart buttons in Telugu; month list in Telugu instead of the browser's month box; Telugu button text moved down (measured) | PASS (120 hand-written names to be checked) |
| 41 | Mill example removed by-products, showed nothing | Keeps rice, broken rice, bran and husk (rice 67% FCI; husk 20%, bran 10% FAO; 3% loss), rice price from this week's Rice mandi reports, "Profit, at least" until bran and husk prices are typed | PASS (commerce.test.ts, test_retest3) |
| 76, 79 | Phone alerts need login; numbers not checked | Unchanged: SMS and WhatsApp are paid services | BLOCKED |
