# Looking after Mandi Desk AP

The app runs by itself. Every day, without anyone doing anything:

| When (IST) | What | Where |
|---|---|---|
| 07:00 | Fetch the last days' mandi prices (history API) | Supabase cron `mandi-recent` |
| 13:00, 19:00 | Fetch today's mandi prices | Supabase cron `mandi-current-1/2` |
| every minute | Store the fetched prices | Supabase cron `mandi-process` |
| 09:17 | **Health check**: feed, retrain, app, MSP table | GitHub Actions `Daily health check` |
| 20:30 | Retrain all models, test, publish the web app | GitHub Actions `Mandi Desk app` |

GitHub switches off scheduled workflows after 60 days without a commit in a public repository; the health check
re-enables both workflows every morning, so this does not happen. If GitHub ever e-mails "scheduled workflows will be
disabled", open *Actions → Daily health check → Run workflow* once.

**You only act when GitHub e-mails you** (a failed run, or an issue labelled `health`). The issue says what is wrong;
find the matching heading below. The issue closes itself when the next check is healthy.

Maintainers: Janani Sree M (GitHub `xjanani1907`, reachjananisree@gmail.com) and Shreyash Shanmukh Piriya (GitHub `shreyashsp25`, piriyayash@gmail.com).
Accounts needed: GitHub `shreyashsp25` (repository), Supabase (project `ynokxkmmuxvthlmzjtql`, org "shreyashsp25's Org"),
data.gov.in (API key), Google Play Console (if published).

---

## A farmer forgot the PIN

On the sign-in screen, "Forgot PIN?" shows Call and WhatsApp buttons to the helper set in **Admin → Help for farmers**
(set this once, to a number someone answers). When the farmer calls: Admin → Farmers → find the mobile number →
**Set new PIN** → tell the farmer the new 6-digit PIN.

## Prices stopped ("No new mandi prices since …")

1. Open Supabase → SQL editor and run `select public.feed_health();`
2. If `fetch_errors_24h` is high: the data.gov.in key may have expired. Log in at data.gov.in → *My account* → copy the
   API key, then run (never commit the key):
   `update private.config set value = '<new key>' where key = 'datagov_key';`
3. If there are no fetches at all: Supabase → *Integrations → Cron* — the five `mandi-*` jobs must be active.
   If missing, run `supabase/live_prices.sql` again (safe to rerun).
4. If the project shows **Paused**: click *Restore project*. (Free projects pause after a week with no use; the daily
   health check normally prevents this.)
5. If data.gov.in itself has no new prices (check https://www.data.gov.in, resource
   `9ef84268-d588-465a-a308-a864a43d0070`), there is nothing to fix: the app keeps working with the last prices and says
   how old they are.

## The "today's prices" fetch has not run

Supabase → *Integrations → Cron* → `mandi-current-1` and `mandi-current-2` must be active (schedules `30 7 * * *` and
`30 13 * * *`, UTC). Re-run `supabase/live_prices.sql` if they are missing.

## data.gov.in changed its format (many fetch errors, or prices with wrong crops)

Run in the SQL editor: `select kind, day, status, left(error, 200) from private.fetch_log order by at desc limit 20;`
The field names used are in `private.process_responses()` in `supabase/live_prices.sql` (`commodity`, `market`,
`modal_price`, `arrival_date`, … for the current resource; `Commodity`, `Modal_Price`, `Arrival_Date` … for history).
Fix the names there, run the file again, and run `select private.queue_current();` to test.

## New commodity names in the feed

The health check lists names the app does not know (for example a renamed crop). Add each to the right crop in
`pipeline/produce.py` (or a new crop with its Telugu name, group and picture), then:
1. run `python pipeline/make_crops_sql.py`, then paste `supabase/all_crops.sql` into the Supabase SQL editor and run it;
2. push to GitHub — the next retrain picks the crop up (prices only at first; advice once it has enough prices and passes the test).

## MSP needs a new season

The Government announces kharif MSPs in May–June and rabi MSPs in September–October (PIB press release
"Cabinet approves MSP …"). Add the new season's numbers to `pipeline/msp.py` (copy the pattern), push. Takes 5 minutes.

## The daily retrain failed (`Mandi Desk app` workflow red)

Open the failed run → the red step shows the error.
- *Maven / Gradle download error (429, timeout)*: click **Re-run failed jobs**.
- *Export mismatch*: a scikit-learn change; the workflow pins `scikit-learn==1.9.1`; keep it pinned.
- *Unit tests failed*: the phone forecast no longer matches Python; do not publish — ask a developer.
The app keeps working with yesterday's models until it is fixed.

## Publishing a new Android version

Every push to `main` builds a signed `MandiDeskAP-play-store.aab` (GitHub → Releases). Upload it in Play Console →
*Production → Create new release*. The version code goes up by itself. The upload key lives only in the GitHub
secrets and in the backup you were given — **keep that backup safe; without it Google must reset the key.**

## Storage rents and weather

- **Rents told by farmers** wait in **Admin → Rents told**. Approve only believable rents (₹ per quintal per month; a 50 kg bag at ₹20 a month = ₹40/q). Three or more approved in a district change the advice there from the next daily build.
- **Weather**: the daily build asks Open-Meteo (free, no key) for the 16-day forecast. If it fails, the app uses the 2015–2024 normals in `data/weather_normals.json` and still works. To refresh the normals (once every few years): `python pipeline/weather.py --normals`.
- **New research numbers** (losses, CWC tariff): edit `pipeline/storage_science.py`; the sources are listed at the top of the file.

## The Mac app is missing from the newest release

GitHub's Mac machines are sometimes all busy in the evening. Android and Windows are published right away; the
**Mac app** workflow (`mac.yml`) adds the Mac app to the newest release right after, and tries again every 3 hours
until it is there. To try at once: GitHub → Actions → **Mac app** → **Run workflow**.

## Adding a crop variety

Supabase → Table Editor → `crop_varieties` → **Insert row**: crop (exactly as in the app, e.g. `Paddy`), a short key,
the English and Telugu names, and in `aliases` every spelling mandis use for it in the Agmarknet feed. Phones pick it
up within a day. (Or add it in `pipeline/varieties.py`, run it, and run the new `supabase/crop_varieties.sql`.)

## Yearly checklist (every October)

- [ ] New MSP seasons added (`pipeline/msp.py`)
- [ ] data.gov.in key still valid (health check green)
- [ ] Play Console: target API level still accepted (Google raises it every August); if not, raise `targetSdkVersion`
      and `compileSdkVersion` in `web/android/variables.gradle` and the `sdkmanager` line in `app.yml`
- [ ] `npm outdated` in `web/` — update and run the tests (`npx vitest run`)
- [ ] Look at the farmers' feedback in the Admin page
