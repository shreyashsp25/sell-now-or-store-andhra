# Mandi Desk AP on iPhone and iPad

Apple does not allow installing app files from a website, so there are three ways, from free and instant to the App Store.

## 1. Today, free: add the web app to the home screen (every iPhone)

1. Open **https://shreyashsp25.github.io/sell-now-or-store-andhra/** in **Safari**.
2. Tap **Share** (the square with the arrow ⬆️) at the bottom → **Add to Home Screen** → **Add**.

It opens full-screen from its own icon, keeps the farmer signed in, works offline after the first visit, and gets every
update automatically. The app itself shows this hint (in Telugu or English) to iPhone users who open it in Safari.

## 2. Free, on your own iPhone: the native app from Xcode

Needs a Mac (Shreyash's MacBook) and a cable. A free Apple ID works, but the app stops opening after **7 days** and must
be installed again (Apple's rule for free accounts).

1. Install **Xcode** from the Mac App Store, and **Node.js 24** from nodejs.org.
2. In Terminal:
   ```
   git clone https://github.com/shreyashsp25/sell-now-or-store-andhra.git
   cd sell-now-or-store-andhra/web
   npm ci
   ```
3. Create the file `web/.env.local` with the public Supabase address and key (Supabase → Project Settings → API:
   "Project URL" and the "anon public" key):
   ```
   VITE_SUPABASE_URL=https://ynokxkmmuxvthlmzjtql.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon public key>
   VITE_DATA_URL=https://shreyashsp25.github.io/sell-now-or-store-andhra/data/
   ```
4. Build and copy into the iOS project: `npm run build && npx cap sync ios`
5. `open ios/App/App.xcodeproj` → click **App** (left) → **Signing & Capabilities** → *Team*: add your Apple ID
   (Personal Team). If Xcode says the bundle identifier is taken, change it, e.g. `com.yourname.mandidesk`.
6. On the iPhone: **Settings → Privacy & Security → Developer Mode → On** (restart). Connect the cable, choose your
   iPhone at the top of Xcode and press **▶ Run**.
7. First time only: iPhone **Settings → General → VPN & Device Management** → your Apple ID → **Trust**.

## 3. App Store (anyone can install)

1. Join the **Apple Developer Program** (USD 99 a year, developer.apple.com/programs; enrol as an individual).
2. App Store Connect → **Apps → +** → new iOS app, bundle ID `com.team10.sellnoworstore.andhra`, name "Mandi Desk AP".
3. In Xcode (steps 1–5 above, Team = your paid account): **Product → Archive → Distribute App → App Store Connect**.
4. Test it with **TestFlight** (up to 10,000 testers by e-mail link), then **Submit for Review**.
5. App Store listing: reuse the texts and screenshots from `PLAY_STORE.md` and `play-store/`; privacy policy URL
   `https://shreyashsp25.github.io/sell-now-or-store-andhra/privacy.html`; for *App Privacy* answer as in the Play
   Data safety table (phone number and name for the account, not used for tracking, no ads). Mention that accounts can be
   deleted in the app (Me → Delete my account), which Apple requires.

The cloud build (GitHub Actions, job "Check iOS build") compiles the iOS project on every release, so step 2 and 3 start
from a project that is known to build.
