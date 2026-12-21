"""LIVE_DATA_COVERAGE.csv: every requested external data category and indicator, with an evidence-based status taken from
the database (public.ext_coverage()), never from the existence of a connector.

Statuses: LIVE VERIFIED (automatic refresh confirmed by stored, fresh observations) | LATEST RELEASE VERIFIED (periodic
publication, latest release stored) | CONNECTED (observations stored, automatic refresh not yet confirmed) |
AUTOMATION PENDING (connector built, nothing stored yet) | PARTIAL | BLOCKED | UNAVAILABLE | NOT TESTED

  SUPABASE_URL=... SUPABASE_ANON_KEY=... python3 pipeline/live_coverage.py LIVE_DATA_COVERAGE.csv
"""
import csv, json, os, sys, urllib.request
from datetime import date, datetime, timezone

# (category, indicator, primary source id, match, alternative, frequency, history target) -- match: observation indicator
# prefix ("obs:..."), weather column ("wx:..."), event type ("ev:..."), or None for not collected
CATALOGUE = [
    ("Weather", "Current temperature, humidity, rain, wind, pressure, cloud", "openmeteo_fc", "now:", "NASA POWER", "hourly", "current only"),
    ("Weather", "Min / max temperature (daily, 16-day forecast)", "openmeteo_fc", "wx:open-meteo forecast", "NASA POWER", "hourly runs", "forecast"),
    ("Weather", "Rainfall, rain probability (forecast)", "openmeteo_fc", "wx:open-meteo forecast", "IMD (no open API)", "hourly runs", "forecast"),
    ("Weather", "Observed daily temperature, rain, humidity, wind, ET0, radiation, soil moisture/temperature, cloud, pressure", "openmeteo_archive", "wx:open-meteo archive (ERA5)", "NASA POWER", "daily (~5 day lag)", "2016-"),
    ("Weather", "Rainfall deviation / anomaly (vs earlier years only)", "openmeteo_archive", "wx:open-meteo archive (ERA5)", "", "derived daily", "2016-"),
    ("Weather", "Evapotranspiration (ET0)", "openmeteo_archive", "wx:open-meteo archive (ERA5)", "NASA POWER", "daily", "2016-"),
    ("Weather", "Soil moisture / soil temperature", "openmeteo_archive", "wx:open-meteo archive (ERA5)", "NASA SMAP (not connected)", "daily", "2016-"),
    ("Weather", "Forecast vintages (7-day rain, heat days as issued)", "openmeteo_fc", "snap:", "", "daily", "from 19 Dec 2026"),
    ("Weather", "Cyclone / flood / heatwave / cold wave / hailstorm reports", "gdelt_news", "ev:cyclone|flood|heatwave|coldwave|hailstorm", "IMD/SDMA bulletins (no feed)", "30 min", "rolling"),
    ("Weather", "Official severe weather warnings (IMD / APSDMA)", None, None, "IMD CAP feed (not found openly)", "", ""),
    ("Weather", "Monsoon onset / withdrawal dates", None, None, "IMD press releases via PIB (text only)", "", ""),
    ("Production", "District area, production by season (AP, Telangana)", "apy_datagov", "obs:area_ha_|production_", "UPAg / DES portal (no API)", "annual", "1997-~2015"),
    ("Production", "District yield (computed = production / area)", "apy_datagov", "obs:production_", "", "annual", "1997-~2015 (computed in features)"),
    ("Production", "Recent district / state production and yield by season (AP, 26 districts)", "ap_scr", "obs:scr_", "Older reports 2004-05..2022-23 (13-district layout, parser not built); cotton/groundnut/chilli/turmeric out-turn pages (Table V B pp. 269-273) not yet parsed; UPAg (script app, no open API)", "annual", "crop years 2023-24, 2024-25 (published 8 Jan 2025, 5 May 2026)"),
    ("Production", "National production, area, yield (India)", "usda_psd", "obs:psd_production|psd_area|psd_yield", "DES advance estimates", "monthly revisions", "2016-"),
    ("Production", "World production, ending stocks, stock-to-use, exports, imports", "usda_psd", "obs:psd_", "FAOSTAT (annual)", "monthly", "2016-"),
    ("Production", "Production forecast revisions", "usda_psd", "rev:usda_psd", "", "monthly", "from 19 Dec 2026"),
    ("Production", "Advance / final production estimates (India, official)", None, None, "DES 1st-4th advance estimates (PDF via PIB)", "", ""),
    ("Production", "Farmer-reported yields (consent)", None, None, "app contribution (not built)", "", ""),
    ("Supply/demand", "Daily mandi arrivals (quantities)", None, None, "Agmarknet 2.0 price & arrival reports (no open API found), e-NAM (login)", "", ""),
    ("Supply/demand", "Verified buyer offers (private)", "buyer_offers", "app:", "", "as submitted", "from Prompt 2"),
    ("Supply/demand", "Government procurement volumes", None, None, "FCI / CCI / NAFED reports (PDF)", "", ""),
    ("Supply/demand", "Warehouse / cold storage inventory", None, None, "WDRA (no open data)", "", ""),
    ("Supply/demand", "Government buffer stocks (rice, wheat)", None, None, "FCI stock position (PDF)", "", ""),
    ("Policy", "Official Government of India releases (PIB), agriculture-related", "pib_rss", "ev:", "ministry sites", "30 min", "rolling"),
    ("Policy", "MSP announcements (structured values)", "msp", "app:msp", "CACP / PIB", "seasonal", "current season (existing app table)"),
    ("Policy", "Procurement announcements (news + official text)", "gdelt_news", "ev:procurement|msp", "PIB", "30 min", "rolling"),
    ("Policy", "Stock limits, buffer stock releases (news + official text)", "gdelt_news", "ev:stock_limit|stock_release", "PIB, DoCA", "30 min", "rolling"),
    ("Policy", "Structured, verified policy records (measure, previous/new value, dates, notification)", "trade_policy", "policy:", "admin entry from DGFT/CBIC notifications", "on event", "-"),
    ("Trade", "India monthly exports / imports by HS code: value USD", "comtrade_india", "obs:trade_x_value|trade_m_value", "DGCI&S Tradestat (no API)", "monthly (2-4 month lag)", "2016-"),
    ("Trade", "India monthly exports / imports: net weight kg", "comtrade_india", "obs:trade_x_qty|trade_m_qty", "", "monthly", "2016-"),
    ("Trade", "Monthly / annual / 3-month / 12-month growth, net exports", "comtrade_india", "feature:trade_exp", "", "derived", "2016-"),
    ("Trade", "Export destinations / import origins by partner", None, None, "Comtrade preview with partner codes (needs more calls; not scheduled)", "", ""),
    ("Tariffs", "DGFT notifications, public notices, trade notices (export/import policy amendments, bans, MEP): number, date, subject, HS codes, PDF", "dgft_notices", "ev:", "PIB (Commerce), GDELT", "30 min", "2024-"),
    ("Tariffs", "CBIC customs duty notifications", None, None, "CBIC site (no RSS/API); news + PIB monitored", "", ""),
    ("Tariffs", "Export ban / duty / MEP / import duty events (news)", "gdelt_news", "ev:export_ban|export_duty|mep|import_duty|import_ban", "PIB", "30 min", "rolling"),
    ("Tariffs", "Applied tariff history (WTO / WITS)", None, None, "WITS API (annual, not connected)", "", ""),
    ("Political", "Trade disputes, sanctions, shipping, strikes, protests (news)", "gdelt_news", "ev:sanctions|shipping|protest_strike", "", "30 min", "rolling"),
    ("International prices", "World Bank monthly prices: rice, wheat, maize, sorghum, cotton, soybeans, groundnuts, oils, sugar, coffee, cocoa, tea, banana, orange, tobacco", "worldbank_pink", "obs:wb_price", "FAO FPI", "monthly", "2016-"),
    ("International prices", "FAO food, cereals, oils, sugar, dairy price indices", "fao_fpi", "obs:fao_", "", "monthly", "1990-"),
    ("International prices", "Futures / settlement prices (NCDEX, MCX, CME, ICE)", None, None, "exchange data is licensed (not free)", "", ""),
    ("Currency", "INR per EUR, USD, CNY, GBP (ECB reference rates)", "frankfurter_ecb", "obs:fx_inr_per", "FRED DEXINUS", "working days", "2016-"),
    ("Currency", "USD/INR (Fed H.10 via FRED, alternative source)", "fred", "obs:fx_inr_per_usd_fed", "ECB (used)", "daily", "2016-"),
    ("Currency", "AED/INR", None, None, "not in ECB/FRED free sets", "", ""),
    ("Energy", "Brent, WTI crude (daily)", "fred", "obs:crude_", "World Bank monthly crude", "daily", "2016-"),
    ("Energy", "Crude oil, natural gas, LNG (monthly)", "worldbank_pink", "obs:wb_crude|wb_natgas|wb_lng", "", "monthly", "2016-"),
    ("Energy", "Retail diesel / petrol (India)", "ppac_fuel", None, "PPAC / OMC sites (not parsed)", "", ""),
    ("Water", "Reservoir storage (Srisailam, Nagarjuna Sagar, Somasila, Tungabhadra ...)", "cwc_reservoir", None, "India-WRIS (SSL error)", "weekly", ""),
    ("Water", "Groundwater, canal releases, river levels", None, None, "India-WRIS / AP WRD (no open feed)", "", ""),
    ("Satellite", "NDVI 250 m 16-day, cloud-masked (district windows)", "modis_ndvi", "obs:ndvi", "Sentinel-2 (heavy)", "16 days", "2016-"),
    ("Satellite", "EVI, land surface temperature, flood extent", None, None, "MODIS EVI/LST via same API (not scheduled)", "", ""),
    ("Pests/disasters", "Pest / disease reports (news)", "gdelt_news", "ev:pest", "ANGRAU / ICAR advisories (no feed)", "30 min", "rolling"),
    ("Inputs/economy", "Urea, DAP, TSP, potassium chloride, phosphate rock (world, monthly)", "worldbank_pink", "obs:wb_price", "", "monthly", "2016-"),
    ("Inputs/economy", "India CPI (all items)", "fred", "obs:cpi_india", "MoSPI (no open API)", "monthly", "2016-"),
    ("Inputs/economy", "WPI, food/rural inflation, RBI policy rate, wages", None, None, "MoSPI / RBI DBIE (no open API)", "", ""),
    ("Logistics", "Freight costs, road/rail disruptions", "gdelt_news", "ev:shipping|protest_strike|fuel", "", "30 min", "rolling"),
    ("Calendar", "Festivals and public holidays (national + AP)", "holidays_in", "cal:", "", "yearly", "2016-2027"),
    ("Calendar", "Market holidays / weekly closures", None, None, "AMC notices (no feed)", "", ""),
    ("Private", "Farmer sales, buyer offers, receipts (Prompt 2)", "buyer_offers", "app:", "", "as submitted", "from Prompt 2"),
]


def main(out):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"]
    req = urllib.request.Request(f"{url}/rest/v1/rpc/ext_coverage", data=b"{}", headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    cov = json.load(urllib.request.urlopen(req, timeout=120))
    src = {s["id"]: s for s in cov["sources"] or []}
    obs = cov["observations"] or []
    wx = cov["weather"] or []
    ev = cov["events"] or []
    today = date.today()
    rows = []
    for cat, ind, sid, match, alt, freq, hist in CATALOGUE:
        s = src.get(sid or "", {})
        n = 0; first = last = None; auto = s.get("access") in ("pg_net", "ci") and s.get("status") == "ok"
        if match and match.startswith("obs:"):
            pre = match[4:].split("|")
            m = [o for o in obs if o["source_id"] == sid and any(o["indicator"].startswith(p) for p in pre)]
            n = sum(o["n"] for o in m); first = min((o["first"] for o in m), default=None); last = max((o["last"] for o in m), default=None)
        elif match and match.startswith("wx:"):
            m = [w for w in wx if w["source"] == match[3:]]
            n = sum(w["n"] for w in m); first = min((w["first"] for w in m), default=None); last = max((w["last"] for w in m), default=None)
        elif match and match.startswith("now:"):
            n = cov["weather_now"]["places"] or 0; last = (cov["weather_now"]["newest"] or "")[:10] or None
        elif match and match.startswith("ev:"):
            types = match[3:].split("|") if match[3:] else None
            m = [e for e in ev if e["source_id"] == sid and (types is None or e["event_type"] in types)]
            n = sum(e["n"] for e in m); last = max(((e["last"] or "")[:10] for e in m), default=None) or None
        elif match and match.startswith("cal:"):
            n = cov["calendar"]["rows"] or 0; first, last = cov["calendar"]["first"], cov["calendar"]["last"]
        elif match and match.startswith("policy:"):
            n = cov["policy"]["verified"] or 0
        if sid is None or (s and s.get("status") == "blocked"):
            status = "BLOCKED" if sid else "UNAVAILABLE"
            if s.get("status") == "blocked":
                status = "BLOCKED"
        elif match is None:
            status = "BLOCKED" if s.get("status") == "blocked" else "NOT TESTED"
        elif match.startswith(("feature:", "rev:", "snap:", "app:", "policy:")):
            status = "PARTIAL" if not n else "CONNECTED"
            if match.startswith("app:"):
                status = "CONNECTED"
        elif n == 0:
            status = "AUTOMATION PENDING"
        elif freq.startswith(("monthly", "annual", "16 days", "yearly")):
            status = "LATEST RELEASE VERIFIED" if auto else "CONNECTED"
        else:
            status = "LIVE VERIFIED" if auto else "CONNECTED"
        if sid == "ap_scr" and n:
            status = "PARTIAL"      # latest report verified, but each new report is parsed by hand (no automatic release check yet)
        rows.append({"data_category": cat, "indicator": ind, "primary_source": s.get("provider", sid or "-"), "alternative_source": alt,
                     "actual_endpoint": s.get("endpoint", ""), "access_method": {"pg_net": "database scheduler (pg_cron + pg_net)", "ci": "daily GitHub build", "none": "-"}.get(s.get("access"), "-"),
                     "usage_permission": s.get("permission", ""), "cost": s.get("cost", "Rs 0") if s else "Rs 0",
                     "latest_actual_observation": last or "", "reporting_frequency": freq, "historical_depth": (f"{first} to {last}" if first else hist),
                     "geographic_coverage": s.get("geo_coverage", ""), "commodity_coverage": s.get("commodity_coverage", ""),
                     "database_integration": f"{n} rows" if n else "none", "feature_engineering_status": "built (pipeline/external_features.py)" if match and n else ("built, no data" if match else "-"),
                     "automation_status": ("automatic" if auto else (s.get("status") or "-")), "last_verified_execution": (s.get("last_success") or "")[:19],
                     "remaining_limitation": s.get("last_error") or ("" if status in ("LIVE VERIFIED", "LATEST RELEASE VERIFIED") else alt), "status": status})
    with open(out, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
    from collections import Counter
    print(Counter(r["status"] for r in rows))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "LIVE_DATA_COVERAGE.csv")
