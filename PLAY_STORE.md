# Publishing Mandi Desk AP on Google Play

Everything Google asks for, ready to copy. The app file to upload is **`MandiDeskAP-play-store.aab`** from the newest
GitHub Release (built and signed automatically by `.github/workflows/app.yml`).

## 1. Account (one time)
1. Go to https://play.google.com/console and create a developer account (one-time US$25, identity check with a government ID).
2. A **personal** account must run a **closed test with at least 12 testers for 14 days in a row** before it can publish
   to everyone (see step 6). An organization account (needs a D-U-N-S number) does not.

## 2. Create the app
- App name: **Mandi Desk AP – Sell or Store**
- Default language: **English (India) – en-IN**; add a translation: **Telugu – te**
- App or game: **App** · Free or paid: **Free**

## 3. Store listing
**Short description (en, max 80):**
Sell now or store? Crop price forecasts from Andhra Pradesh mandi prices.

**Short description (te):**
ఇప్పుడే అమ్మాలా, నిల్వ చేయాలా? ఆంధ్రప్రదేశ్ మండి ధరలతో పంట ధరల అంచనా.

**Full description (en):**
Mandi Desk helps Andhra Pradesh farmers decide: sell the crop today, or store it and sell later?

• Choose your crop – every crop sold in Andhra Pradesh mandis: paddy, chillies, cotton, groundnut, pulses, cashew, tamarind, onion, tomato, banana, mango and more – your district and how much you have.
• Today's mandi price is filled in from the government's Agmarknet prices, updated twice a day.
• Get one clear answer – "Sell now" or "Store 8 weeks" – with the money you may gain and the chance it pays, after storage loss, rent and interest. Storing is advised only when it is worth it and likely to pay.
• See the government support price (MSP) and where to sell at MSP, a better-paying mandi near you, and tell us when you need the money.
• Listen to the advice in Telugu.
• See mandi prices across Andhra Pradesh, the best months to sell, and the price history.
• Save advice, record what you finally sold for, and tell other farmers today's price.
• Fully in Telugu or English. Log in with your mobile number and a 6-digit PIN – no email needed. No ads.

The forecasts come from 25 years of mandi prices and are retrained every day with new prices. They show chances, not promises.
Made by students of Amrita Vishwa Vidyapeetham, Bengaluru.

**Full description (te):**
మండి డెస్క్ ఆంధ్రప్రదేశ్ రైతులకు సహాయం చేస్తుంది: పంటను ఈరోజే అమ్మాలా, నిల్వ చేసి తర్వాత అమ్మాలా?

• మీ పంట – ఆంధ్రప్రదేశ్ మండీలలో అమ్మే ప్రతి పంట: వరి, మిర్చి, పత్తి, వేరుశనగ, పప్పు ధాన్యాలు, జీడి గింజలు, చింతపండు, ఉల్లి, టమాటా, అరటి, మామిడి ఇంకా ఎన్నో – జిల్లా, పరిమాణం ఎంచుకోండి.
• ప్రభుత్వ అగ్‌మార్క్‌నెట్ నుండి నేటి మండి ధర వస్తుంది – రోజుకు రెండుసార్లు అప్‌డేట్.
• ఒకే స్పష్టమైన సలహా – "ఇప్పుడే అమ్మండి" లేదా "8 వారాలు నిల్వ చేయండి" – ఎంత ఎక్కువ రావచ్చు, లాభం అవకాశం ఎంత. లాభం ఖచ్చితంగా ఉన్నప్పుడే నిల్వ సలహా.
• ప్రభుత్వ కనీస మద్దతు ధర (MSP), MSP కి ఎక్కడ అమ్మాలి, దగ్గరలో ఎక్కువ ధర ఇచ్చే మండి, డబ్బు ఎప్పుడు కావాలో చెప్పి సలహా.
• సలహాను తెలుగులో వినండి.
• ఆంధ్రప్రదేశ్ మండి ధరలు, అమ్మడానికి మంచి నెలలు, ధరల చరిత్ర చూడండి.
• సలహాను సేవ్ చేయండి, అమ్మిన ధర నమోదు చేయండి, ఇతర రైతులకు నేటి ధర చెప్పండి.
• పూర్తిగా తెలుగు లేదా ఇంగ్లీష్‌లో. మొబైల్ నంబర్, 6 అంకెల పిన్‌తో లాగిన్ – ఇమెయిల్ అవసరం లేదు. ప్రకటనలు లేవు.

**Graphics** (in `play-store/`): app icon `icon-512.png`, feature graphic `feature-graphic.png` (1024×500),
phone screenshots `screenshot-*.png` (1080×1920, Telugu and English).

**Category:** Business · **Tags:** agriculture, prices · **Contact email:** piriyayash@gmail.com (Play Console takes one address; the second contact is reachjananisree@gmail.com, also listed in the privacy policy) · **Developers:** Janani Sree M and Shreyash Shanmukh Piriya
**Privacy policy URL:** https://shreyashsp25.github.io/sell-now-or-store-andhra/privacy.html

## 4. App content (Policy → App content)
- **Privacy policy:** the URL above.
- **App access:** "All or some functionality is restricted" → add the reviewer login (mobile number and PIN) that is in
  the delivery message (kept out of this public file). Instructions: "Log in with the mobile number and PIN. Today tab shows the advice."
- **Ads:** No ads.
- **Content rating:** questionnaire, category "Utility, Productivity, Communication, or Other". Answer **No** to violence, sexuality,
  language, controlled substances, gambling. Users can interact? **Yes** – users can share mandi prices (reviewed by an admin before others see them);
  no chat. Expected rating: **Everyone / 3+**.
- **Target audience:** **18 and over** (farmers). Not designed for children.
- **News app:** No. **COVID-19 app:** No. **Government app:** No (it uses public government data but is not made by a government).
- **Financial features:** None (no loans, payments or trading; it only shows price forecasts).
- **Health:** No.

### Data safety form
| Question | Answer |
|---|---|
| Does your app collect or share user data? | **Yes, collects; does not share** |
| Encrypted in transit? | **Yes** |
| Can users request deletion? | **Yes** – in the app (Me → Delete my account) and at https://shreyashsp25.github.io/sell-now-or-store-andhra/delete-account.html |
| Personal info → **Phone number** | Collected · required · purpose: **Account management** |
| Personal info → **Name** | Collected · optional · Account management, App functionality |
| Personal info → **Other info** (district, village, crops, farm size) | Collected · optional · App functionality |
| App activity → **Other user-generated content** (saved advice, reported prices, feedback) | Collected · optional · App functionality |
| App activity → **App interactions** (logged in, saved advice) | Collected · Analytics |
| Location, contacts, photos, files, device IDs, financial info, health | **Not collected** |
| Shared with third parties | **No** (Supabase stores it for us as a service provider; that is not "sharing") |

**Account deletion URL** (Data safety → Data deletion): https://shreyashsp25.github.io/sell-now-or-store-andhra/delete-account.html

## 5. App signing
Choose **"Use Google-generated key" (Play App Signing)**. The `.aab` from GitHub is signed with our private **upload key**
(GitHub secret `MANDI_KEYSTORE_B64`; a backup copy was given to you separately – keep it safe and private).
If the upload key is ever lost, Google can reset it for you (Play Console → App integrity).

## 6. Testing, then production
1. **Testing → Closed testing → Create track**, upload the `.aab`, add an email list of **at least 12 testers** (their Gmail addresses), save, send for review.
2. Share the opt-in link with testers; they install from Play and keep it installed. Ask them to open it a few times.
3. After **14 days** with 12+ testers opted in, Play Console shows **"Apply for production"**. Answer the questions about the test.
4. When approved: **Production → Create release**, upload the newest `.aab`, roll out.

## 7. Updates
Every push to `web/` builds a new signed `.aab` with a higher version number (GitHub Release `app-v3.N`). Upload it to the
same Play track. The forecast models update every day by themselves – no new app version needed for that.
