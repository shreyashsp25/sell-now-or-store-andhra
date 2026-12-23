"""Daily health check for Mandi Desk AP. Run by .github/workflows/health.yml every morning.

Checks that everything farmers depend on still works, and fails (so GitHub e-mails the repository owner and opens an
issue with the details) when something needs a person:
  1. the government price feed is still arriving (data.gov.in -> Supabase), without errors;
  2. the twice-daily "today's prices" fetch ran in the last 30 hours;
  3. no new commodity name appeared that the app does not know (it would be silently left out);
  4. the daily model retrain ran (published index.json is less than 30 hours old) and the web app is online;
  5. the MSP table has a season for today, and warns 30 days before a crop's last MSP season ends.
Exit code 0 = healthy, 1 = something to fix. Writes health_report.md for the issue.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from produce import COMMODITY_TO_CROP, key  # noqa: E402
import msp as MSPS  # noqa: E402

NOT_CROPS = {key(n) for n in ["Fish", "Prawn", "Ghee", "Wood", "Firewood", "Other Pulses", "Butter",
                              "Ground Nut Oil", "Coconut Oil", "Mustard Oil", "Castor Oil", "Sugar", "Dalda", "Maida Atta",
                              "Wheat Atta", "Soji", "Beaten Rice", "Sabu Dan", "Bull", "Calf", "Cow", "Goat", "He Buffalo",
                              "Ox", "Pigs", "She Buffalo", "She Goat", "Sheep", "Skin And Hide"]}
APP = os.environ.get("APP_URL", "https://shreyashsp25.github.io/sell-now-or-store-andhra/")


def get(url, headers=None, data=None, timeout=60):
    req = urllib.request.Request(url, headers=headers or {}, data=data)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read()


def main():
    problems, warnings, info = [], [], []
    now = datetime.now(timezone.utc)
    url, k = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_ANON_KEY", "")

    # 1-3. price feed
    if not url or not k:
        problems.append("SUPABASE_URL / SUPABASE_ANON_KEY secrets are missing, so the feed cannot be checked.")
    else:
        try:
            _, body = get(f"{url}/rest/v1/rpc/feed_health", data=b"{}", headers={
                "apikey": k, "Authorization": f"Bearer {k}", "Content-Type": "application/json"})
            h = json.loads(body)
            info.append(f"Feed: latest price day {h['latest_price_day']}, {h['prices_last_3_days']} prices in 3 days, "
                        f"{h['fetches_24h']} fetches and {h['fetch_errors_24h']} errors in 24 h, {h['cron_jobs_active']} scheduled jobs.")
            latest = date.fromisoformat(h["latest_price_day"]) if h["latest_price_day"] else None
            if latest is None or (date.today() - latest).days > 4:
                problems.append(f"No new mandi prices since {latest}. Check the data.gov.in API key and the Supabase cron jobs "
                                "(MAINTENANCE.md, 'Prices stopped').")
            elif h["prices_last_3_days"] < 50:
                warnings.append(f"Only {h['prices_last_3_days']} prices in 3 days (usually several hundred). Maybe holidays; "
                                "if it lasts, see MAINTENANCE.md.")
            last_cur = h.get("last_current_fetch")
            if not last_cur or now - datetime.fromisoformat(last_cur) > timedelta(hours=30):
                problems.append(f"The twice-daily 'today's prices' fetch has not run since {last_cur}. "
                                "Check cron jobs mandi-current-1/2 (MAINTENANCE.md).")
            if h["fetches_24h"] and h["fetch_errors_24h"] > 0.2 * h["fetches_24h"]:
                problems.append(f"{h['fetch_errors_24h']} of {h['fetches_24h']} fetches failed in 24 h. "
                                "data.gov.in may have changed or the key expired (MAINTENANCE.md).")
            # other-state pages time out now and then and are retried; only a lasting, large share is worth a look
            ie, it_ = h.get("interstate_errors_24h") or 0, h.get("interstate_fetches_24h") or 0
            if it_ >= 20 and ie > 0.5 * it_:
                warnings.append(f"{ie} of {it_} other-state page downloads failed in 24 h (timeouts are retried automatically; "
                                "Andhra prices are not affected).")
            # external intelligence (Prompt 3): counted separately so a rate-limited news API never looks like a broken price feed
            ext = h.get("ext_sources_status") or []
            bad = [e for e in ext if e.get("status") in ("failing", "stale")]
            if bad:
                warnings.append("External data sources needing a look (Admin > sources): " + "; ".join(
                    f"{e['id']} {e['status']} (last success {(e.get('last_success') or 'never')[:16]}): {(e.get('error') or '')[:80]}" for e in bad))
            wx = next((e for e in ext if e["id"] == "openmeteo_fc"), None)
            if wx and (not wx.get("last_success") or now - datetime.fromisoformat(wx["last_success"]) > timedelta(hours=6)):
                warnings.append("Shared weather cache not refreshed for 6 hours; phones fall back to asking Open-Meteo directly.")
            info.append(f"External sources: {sum(1 for e in ext if e.get('status') == 'ok')} ok of {len(ext)}.")
            if h["cron_jobs_active"] < 5:
                problems.append(f"Only {h['cron_jobs_active']} of 5 scheduled jobs are active in Supabase.")
            new = sorted(c for c in h["untagged_commodities_14d"] if key(c) not in COMMODITY_TO_CROP and key(c) not in NOT_CROPS)
            if new:
                warnings.append("New commodity names in the feed that the app does not know yet: " + ", ".join(new) +
                                ". Add them to pipeline/produce.py (and run supabase/all_crops.sql) - see MAINTENANCE.md.")
            # reporting-unit changes kept out of prices until an admin reviews them (supabase/units_schema.sql)
            _, body = get(f"{url}/rest/v1/unit_anomalies?status=eq.open&select=commodity,market,arrival_date,guess&order=arrival_date.desc",
                          headers={"apikey": k, "Authorization": f"Bearer {k}"})
            ua = json.loads(body)
            if ua:
                ex = "; ".join(f"{a['commodity']} at {a['market']} {a['arrival_date']} ({a['guess']})" for a in ua[:5])
                warnings.append(f"{len(ua)} mandi price(s) look like a reporting-unit change and are kept out of the app until "
                                f"reviewed in Admin > Units: {ex}.")
        except Exception as e:  # noqa: BLE001
            problems.append(f"Could not read the feed health from Supabase: {e}. Is the project paused? "
                            "(Free Supabase projects pause after a week without use - MAINTENANCE.md.)")

    # 4. retrain and website
    try:
        _, body = get(APP + "data/index.json")
        ix = json.loads(body)
        age = now - datetime.fromisoformat(ix["generated_at"])
        tiers = {}
        for c in ix["crops"]:
            tiers[c["tier"]] = tiers.get(c["tier"], 0) + 1
        info.append(f"App data built {age.total_seconds() / 3600:.0f} h ago; crops {len(ix['crops'])} {tiers}.")
        if age > timedelta(hours=30):
            problems.append(f"The daily model retrain has not published for {age}. Look at the 'Mandi Desk app' workflow runs.")
        if len(ix["crops"]) < 25:
            problems.append(f"Only {len(ix['crops'])} crops in the app (expected at least 25).")
        status, _ = get(APP)
        if status != 200:
            problems.append(f"The web app returned HTTP {status}.")
    except Exception as e:  # noqa: BLE001
        problems.append(f"The web app or its data could not be loaded: {e}")

    # 5. MSP table
    today = date.today().isoformat()
    soon = (date.today() + timedelta(days=30)).isoformat()
    for crop, rows in MSPS.MSP.items():
        last = max(b for _, b, _, _, _ in rows)
        if last < today:
            problems.append(f"MSP for {crop} ended on {last}: add the new season to pipeline/msp.py.")
        elif last < soon:
            warnings.append(f"MSP for {crop} ends on {last}: add the next season to pipeline/msp.py when it is announced.")

    lines = ["# Mandi Desk AP - daily health check", "", f"Checked {now:%Y-%m-%d %H:%M} UTC.", ""]
    if problems:
        lines += ["## Needs fixing", *[f"- {p}" for p in problems], ""]
    if warnings:
        lines += ["## Warnings", *[f"- {w}" for w in warnings], ""]
    lines += ["## Status", *[f"- {i}" for i in info], "", "How to fix each item: MAINTENANCE.md in the repository."]
    Path("health_report.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
