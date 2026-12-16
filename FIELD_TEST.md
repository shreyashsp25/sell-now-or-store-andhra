# Field test with farmers / రైతులతో క్షేత్ర పరీక్ష

The app was designed for Telugu farmers who may not read much, but it has only been tested by computers. One afternoon
with 8–10 farmers will show what really confuses them. This kit is everything you need. Allow 20 minutes per farmer.

## Who to ask (8–10 farmers)

Mix them, because each group finds different problems:
- at least 3 farmers over 50, and at least 3 women;
- at least 3 who rarely read (they will rely on pictures and the 🔊 button);
- different crops: paddy, a pulse (red gram / black gram), chillies or cotton, a vegetable, and cashew or banana if possible;
- at least 2 districts.

Good places: a Rythu Seva Kendram (RSK) on a busy day, a mandi yard in the morning, a farmer producer organisation (FPO)
meeting, or the villages of team members' families.

## Before you go

- Install `MandiDeskAP.apk` (GitHub → Releases) on **two** Android phones, or open the web link in Chrome.
- Charge the phones; carry a power bank. Check mobile data works at the place.
- Print this page and the score sheet below (one per farmer).
- **Do not** ask farmers to type their own mobile number if they are unsure; use the team's test numbers
  (any 10-digit number starting 6–9 that nobody uses, PIN `482915`), and delete those accounts afterwards
  (Me → Delete my account).

## Say this first / ముందుగా ఇలా చెప్పండి

> "We made a phone app that tells farmers whether to sell the crop now or store it. We are testing **the app, not you**.
> If something is hard, that is the app's fault, and it helps us fix it. Please think aloud. We will not record your
> name or phone number."
>
> "రైతులకు పంట ఇప్పుడే అమ్మాలా, నిల్వ చేయాలా అని చెప్పే ఫోన్ యాప్ తయారు చేశాము. మేము **యాప్‌ను పరీక్షిస్తున్నాం, మిమ్మల్ని కాదు**.
> ఏదైనా కష్టంగా ఉంటే అది యాప్ తప్పు; అది సరిచేయడానికి మాకు సహాయపడుతుంది. మీకు ఏమనిపిస్తుందో గట్టిగా చెప్పండి.
> మీ పేరు, ఫోన్ నంబర్ రాసుకోము."

## The tasks / పనులు

Give the phone with the app **closed**. Read each task aloud. **Do not help** unless the farmer is stuck for 1 minute;
then help, and mark the task "needed help".

| # | Task (say it in Telugu) | Success = |
|---|---|---|
| 1 | "యాప్ తెరిచి, తెలుగు ఎంచుకుని, కొత్త ఖాతా తెరవండి." (Open the app, choose Telugu, make an account.) | Reaches the Today screen |
| 2 | "మీ పంట ఎంచుకోండి." (Choose your crop.) | Their own crop is shown at the top |
| 3 | "ఈరోజు మండి ధర ఎంత?" (What is today's mandi price?) | Says the price shown (₹ per quintal) |
| 4 | "ఇప్పుడే అమ్మాలా, నిల్వ చేయాలా — యాప్ ఏమంటోంది?" (What does the app say: sell or store?) | Says the advice correctly |
| 5 | "ఆ సలహాను వినండి." (Listen to the advice.) | Finds and taps 🔊 |
| 6 | "ప్రభుత్వ మద్దతు ధర (MSP) ఎంత?" (What is the government support price?) — for MSP crops | Finds the MSP card |
| 7 | "మీకు డబ్బు ఈ వారమే కావాలంటే, సలహా మారుతుందా?" (If you need money this week, does the advice change?) | Taps "ఈ వారమే" and reads the new advice |
| 8 | "మీ దగ్గరలో ఏ మండిలో ఎక్కువ ధర ఉంది?" (Which nearby mandi pays more?) | Finds the Prices tab list |

## Then ask / తర్వాత అడగండి

1. "యాప్ చెప్పిన సలహాను మీరు నమ్ముతారా? ఎందుకు?" (Would you trust the advice? Why / why not?)
2. "ఏది కష్టంగా అనిపించింది?" (What was hard?)
3. "ఏ పదం అర్థం కాలేదు?" (Which word did you not understand?) — write the exact word.
4. "మీ కుటుంబంలో ఎవరైనా ఫోన్ చూసి చెబుతారా, మీరే చూస్తారా?" (Who would use the phone — you or a family member?)
5. "నిర్ణయం తీసుకోవడానికి ఇంకా ఏమి తెలియాలి?" (What else do you need to know to decide?)
6. "మీరు దీన్ని వాడతారా? 1 నుండి 5 వరకు." (Would you use it? 1–5.)

## Score sheet (one per farmer)

```
Farmer #___   Age group: <35 / 35-50 / >50   M / F   Reads: easily / a little / not much
Crop: __________   District: __________   Own phone: smartphone / basic / none

Task   Done alone   Needed help   Failed   Time (min)   What happened (exact words, where they tapped)
1      [ ]          [ ]           [ ]      ____
2      [ ]          [ ]           [ ]      ____
3      [ ]          [ ]           [ ]      ____
4      [ ]          [ ]           [ ]      ____
5      [ ]          [ ]           [ ]      ____
6      [ ]          [ ]           [ ]      ____
7      [ ]          [ ]           [ ]      ____
8      [ ]          [ ]           [ ]      ____

Trust (Q1): ______________________   Hard (Q2): ______________________
Words not understood (Q3): ______________________
Would use (1-5): ___
```

## After the test

- Count, for each task, how many farmers did it alone. **Any task fewer than 7 of 10 managed alone is a problem to fix.**
- Every word in Q3 heard from 2 or more farmers → change it in `web/src/lib/i18n.tsx` (all app words are there, English
  and Telugu side by side).
- Write each problem as a GitHub issue (title = what went wrong, body = what the farmer said), label `farmer-test`.
- Delete the test accounts.

## What the app already measures by itself

The Admin page shows, without names: how many farmers used the app this week, how many saved advice, and the answers to
"Was this advice useful? 👍 / 👎" under each advice. Check it every week after the app is shared.
