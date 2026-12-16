"""Weather for each district and what it does to storage losses. Weather data: Open-Meteo.com (CC BY 4.0).

Every day (from build_models.py): the 16-day forecast for each district headquarters; after day 16 the usual
weather for those calendar days (10-year averages, data/weather_normals.json, refreshed by `python
pipeline/weather.py --normals`). For each storage kind (storage_science.KINDS) the daily loss multiplier is averaged
over the next 4, 8 and 12 weeks and divided by its all-year Andhra average, so that average weather gives exactly
the research loss rate, a humid or hot spell more, a cool dry spell less.
Standard library only, so it runs in GitHub Actions, on a laptop or anywhere.
"""
from __future__ import annotations

import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from storage_science import KINDS  # noqa: E402

# district headquarters (Open-Meteo geocoding, Dec 2026) for the 13 districts the models use
DISTRICTS = {
    "Srikakulam": (18.299, 83.898), "Vijayanagaram": (18.117, 83.411), "Visakhapatnam": (17.68, 83.202),
    "East Godavari": (16.96, 82.238), "West Godavari": (16.713, 81.104), "Krishna": (16.507, 80.647),
    "Guntur": (16.3, 80.457), "Prakasam": (15.504, 80.045), "Nellore": (14.45, 79.987), "Kurnool": (15.829, 78.036),
    "Anantapur": (14.678, 77.608), "Cuddapah": (14.48, 78.823), "Chittor": (13.211, 79.096),
}
NORMALS = ROOT / "data" / "weather_normals.json"
H = (4, 8, 12)
SOURCE = "Weather: Open-Meteo.com (CC BY 4.0)"


def _get(url, params, tries=4):
    q = url + "?" + urllib.parse.urlencode(params, safe=",")
    for i in range(tries):
        try:
            with urllib.request.urlopen(q, timeout=90) as r:
                return json.load(r)
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def _multi(data):
    return data if isinstance(data, list) else [data]


def fetch_normals(first=2015, last=2024):
    """Day-of-year averages of daily mean temperature, humidity and rain, 10 years, all districts (one call)."""
    names = list(DISTRICTS)
    d = _get("https://archive-api.open-meteo.com/v1/archive", {
        "latitude": ",".join(str(DISTRICTS[n][0]) for n in names), "longitude": ",".join(str(DISTRICTS[n][1]) for n in names),
        "start_date": f"{first}-01-01", "end_date": f"{last}-12-31", "timezone": "Asia/Kolkata",
        "daily": "temperature_2m_mean,relative_humidity_2m_mean,precipitation_sum"})
    out = {"source": SOURCE, "years": f"{first}-{last}", "districts": {}}
    for name, loc in zip(names, _multi(d)):
        sums = {}
        for day, t, rh, p in zip(loc["daily"]["time"], loc["daily"]["temperature_2m_mean"],
                                 loc["daily"]["relative_humidity_2m_mean"], loc["daily"]["precipitation_sum"]):
            if t is None or rh is None:
                continue
            k = day[5:]                                     # "MM-DD"
            s = sums.setdefault(k, [0.0, 0.0, 0.0, 0])
            s[0] += t; s[1] += rh; s[2] += p or 0.0; s[3] += 1
        out["districts"][name] = {k: [round(v[0] / v[3], 2), round(v[1] / v[3], 1), round(v[2] / v[3], 2)]
                                  for k, v in sorted(sums.items())}
    return out


def fetch_forecast():
    names = list(DISTRICTS)
    d = _get("https://api.open-meteo.com/v1/forecast", {
        "latitude": ",".join(str(DISTRICTS[n][0]) for n in names), "longitude": ",".join(str(DISTRICTS[n][1]) for n in names),
        "forecast_days": 16, "timezone": "Asia/Kolkata",
        "daily": "temperature_2m_mean,temperature_2m_max,relative_humidity_2m_mean,precipitation_sum,precipitation_probability_max"})
    out = {}
    for name, loc in zip(names, _multi(d)):
        dl = loc["daily"]
        out[name] = [{"day": t, "t": a, "tmax": b, "rh": c, "rain": p or 0.0, "pop": q}
                     for t, a, b, c, p, q in zip(dl["time"], dl["temperature_2m_mean"], dl["temperature_2m_max"],
                                                  dl["relative_humidity_2m_mean"], dl["precipitation_sum"],
                                                  dl["precipitation_probability_max"]) if a is not None and c is not None]
    return out


def _normal(normals, district, day):
    n = normals["districts"][district]
    return n.get(day.strftime("%m-%d")) or n.get((day - timedelta(days=1)).strftime("%m-%d"))   # 29 Feb


def year_average(normals):
    """All-year, all-district average of each kind's multiplier: average weather = research loss rate."""
    avg = {}
    for kind, f in KINDS.items():
        vals = [f(v[0], v[1]) for n in normals["districts"].values() for v in n.values()]
        avg[kind] = sum(vals) / len(vals)
    return avg


def build(normals, forecast=None, today=None):
    today = today or date.today()
    avg = year_average(normals)
    res = {"source": SOURCE, "normals_years": normals["years"], "updated": today.isoformat(),
           "forecast": bool(forecast), "districts": {}}
    for district in DISTRICTS:
        fc = {r["day"]: r for r in (forecast or {}).get(district, [])}
        days = []
        for i in range(7 * max(H)):
            day = today + timedelta(days=i)
            r = fc.get(day.isoformat())
            if r:
                days.append((r["t"], r["rh"], r["rain"], True))
            else:
                t, rh, rain = _normal(normals, district, day)
                days.append((t, rh, rain, False))
        mult = {kind: {str(h): round(sum(f(t, rh) for t, rh, _, _ in days[:7 * h]) / (7 * h) / avg[kind], 3) for h in H}
                for kind, f in KINDS.items()}
        nxt = [fc[k] for k in sorted(fc)][:7]
        week = {"t": round(sum(r["t"] for r in nxt) / len(nxt), 1), "rh": round(sum(r["rh"] for r in nxt) / len(nxt)),
                "rain_mm": round(sum(r["rain"] for r in nxt)), "rain_days": sum(1 for r in nxt if r["rain"] >= 2.5),
                "tmax": round(max(r["tmax"] for r in nxt if r["tmax"] is not None), 1)} if nxt else None
        alerts = []
        if nxt:
            if sum(r["rain"] for r in nxt[:3]) >= 20:
                alerts.append("rain")
            if week["rh"] >= 80:
                alerts.append("humid")
            if week["tmax"] >= 38:
                alerts.append("heat")
        usual = _normal(normals, district, today)
        res["districts"][district] = {"week": week, "usual_rh": usual[1], "usual_t": usual[0], "alerts": alerts, "mult": mult}
    return res


def today_weather():
    """For build_models.py: never fails; without a forecast it falls back to the usual weather."""
    normals = json.loads(NORMALS.read_text())
    try:
        fc = fetch_forecast()
    except Exception as e:  # noqa: BLE001
        print("Weather forecast unavailable, using usual weather:", str(e)[:120])
        fc = None
    return build(normals, fc)


if __name__ == "__main__":
    if "--normals" in sys.argv:
        NORMALS.write_text(json.dumps(fetch_normals(), separators=(",", ":")))
        print("Saved", NORMALS)
    w = today_weather()
    for k, v in w["districts"].items():
        print(f"{k:14s} {v['week']} alerts={v['alerts']} durable12={v['mult']['durable']['12']} onion12={v['mult']['onion']['12']}")


_SEASON_CACHE = {}


def seasonal_mult(normals, kind, district, start, h):
    """Loss multiplier for storing h weeks from date `start` in an average year (10-year normals), relative to the
    all-year Andhra average. Used by the backtest, where the real forecast of those past days is not known."""
    key = (kind, district, start.strftime("%m-%d"), h)
    if key in _SEASON_CACHE:
        return _SEASON_CACHE[key]
    f = KINDS[kind]
    if (kind, "avg") not in _SEASON_CACHE:
        vals = [f(v[0], v[1]) for n in normals["districts"].values() for v in n.values()]
        _SEASON_CACHE[(kind, "avg")] = sum(vals) / len(vals)
    avg = _SEASON_CACHE[(kind, "avg")]
    if district not in normals["districts"]:
        vals = [seasonal_mult(normals, kind, d, start, h) for d in normals["districts"]]
        out = sum(vals) / len(vals)
    else:
        days = [_normal(normals, district, start + timedelta(days=i)) for i in range(7 * h)]
        out = sum(f(t, rh) for t, rh, _ in days) / len(days) / avg
    _SEASON_CACHE[key] = out
    return out
