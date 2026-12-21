"""External data the database cannot fetch itself, collected in the daily GitHub build and published as one compact JSON
(web/public/data/external/external.json). The database imports it (ext_sources 'ci_external', parser ext_json).

Connectors (each independent; one failing never stops the others; status of every connector goes into "sources"):
  fred            FRED CSV: Brent, WTI (daily), Henry Hub gas (daily), USD/INR (Fed H.10, daily), India CPI (monthly)
  worldbank_pink  World Bank Pink Sheet monthly prices: crops, oils, fertilisers, energy (USD, original units)
  usda_psd        USDA PSD bulk CSV: India / World / competitor production, area, yield, stocks, trade per marketing year
  holidays_in     python-holidays: national + Andhra Pradesh public and optional holidays/festivals

Observation row: [source_id, indicator, commodity, geo, period, obs_date, value, unit, value_orig, unit_orig, status]
Missing values are left out (never written as 0). Original units are kept; conversions happen in the feature pipeline.
"""
import argparse, csv, io, json, re, sys, time, urllib.request, zipfile
from datetime import date, datetime, timezone
from pathlib import Path

START = date(2016, 1, 1)
UA = {"User-Agent": "MandiDeskAP-data-pipeline/1.0 (+https://shreyashsp25.github.io/sell-now-or-store-andhra/)"}


def get(url, timeout=120, tries=3):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            if getattr(e, "code", None) == 429:
                time.sleep(30 * (i + 1))
            else:
                time.sleep(5 * (i + 1))
    raise last


# ---------------- FRED ----------------
FRED = {  # id: (indicator, commodity, geo, period, unit)
    "DCOILBRENTEU": ("crude_brent_usd_bbl", "", "world", "D", "USD/bbl"),
    "DCOILWTICO": ("crude_wti_usd_bbl", "", "world", "D", "USD/bbl"),
    "DHHNGSP": ("natgas_henryhub_usd_mmbtu", "", "world", "D", "USD/mmBtu"),
    "DEXINUS": ("fx_inr_per_usd_fed", "", "world", "D", "INR/USD"),
    "INDCPIALLMINMEI": ("cpi_india_all_items", "", "IN", "M", "index 2015=100"),
}


def fred():
    rows = []
    for sid, (ind, com, geo, per, unit) in FRED.items():
        txt = get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={START.isoformat()}").decode()
        rd = csv.reader(io.StringIO(txt))
        head = next(rd)
        if len(head) < 2:
            raise ValueError(f"schema change in {sid}: {head}")
        for d, v in rd:
            if v in ("", "."):
                continue                                   # FRED marks missing days with "."; not a zero
            rows.append(["fred", ind, com, geo, per, d[:10], float(v), unit, float(v), unit, "valid"])
    return rows


# ---------------- World Bank Pink Sheet ----------------
PINK = {  # column header in "Monthly Prices": (indicator, commodity, unit)
    "Crude oil, Brent": ("wb_crude_brent", "", "USD/bbl"), "Crude oil, average": ("wb_crude_avg", "", "USD/bbl"),
    "Natural gas, Europe": ("wb_natgas_europe", "", "USD/mmBtu"), "Liquefied natural gas, Japan": ("wb_lng_japan", "", "USD/mmBtu"),
    "Rice, Thai 5% ": ("wb_price", "Rice", "USD/t"), "Rice, Viet Namese 5%": ("wb_price_vietnam5", "Rice", "USD/t"),
    "Wheat, US HRW": ("wb_price", "Wheat", "USD/t"), "Maize": ("wb_price", "Maize", "USD/t"), "Sorghum": ("wb_price", "Jowar", "USD/t"),
    "Cotton, A Index": ("wb_price", "Cotton", "USD/kg"), "Soybeans": ("wb_price", "Soyabean", "USD/t"),
    "Groundnuts": ("wb_price", "Groundnut", "USD/t"), "Groundnut oil **": ("wb_price_oil", "Groundnut", "USD/t"),
    "Palm oil": ("wb_price", "Palm oil", "USD/t"), "Sunflower oil": ("wb_price_oil", "Sunflower Seed", "USD/t"),
    "Soybean oil": ("wb_price", "Soybean oil", "USD/t"), "Coconut oil": ("wb_price_oil", "Copra", "USD/t"),
    "Rapeseed oil": ("wb_price_oil", "Mustard", "USD/t"), "Sugar, world": ("wb_price", "Sugar", "USD/kg"),
    "Coffee, Robusta": ("wb_price", "Coffee", "USD/kg"), "Coffee, Arabica": ("wb_price_arabica", "Coffee", "USD/kg"),
    "Cocoa": ("wb_price", "Cocoa", "USD/kg"), "Tea, Kolkata": ("wb_price", "Tea", "USD/kg"),
    "Banana, US": ("wb_price", "Banana", "USD/kg"), "Orange": ("wb_price", "Orange", "USD/kg"), "Tobacco, US import u.v.": ("wb_price", "Tobacco", "USD/t"),
    "Urea ": ("wb_price", "Urea", "USD/t"), "DAP": ("wb_price", "DAP", "USD/t"), "TSP": ("wb_price", "TSP", "USD/t"),
    "Potassium chloride **": ("wb_price", "MOP", "USD/t"), "Phosphate rock": ("wb_price", "Phosphate rock", "USD/t"),
}


def pink_url():
    html = get("https://www.worldbank.org/en/research/commodity-markets").decode("utf-8", "ignore")
    m = re.search(r"https://thedocs\.worldbank\.org/[^\"']+CMO-Historical-Data-Monthly\.xlsx", html)
    if not m:
        raise ValueError("Pink Sheet monthly XLSX link not found on the World Bank page")
    return m.group(0)


def pink():
    import openpyxl
    url = pink_url()
    wb = openpyxl.load_workbook(io.BytesIO(get(url, timeout=180)), read_only=True, data_only=True)
    ws = wb["Monthly Prices"]
    head = None; rows = []; units = None
    for r in ws.iter_rows(values_only=True):
        if head is None and r and "Crude oil, Brent" in [str(x) for x in r if x]:
            head = [str(x) if x is not None else "" for x in r]; continue
        if head is not None and units is None:
            units = r; continue
        if head is None or not r or not isinstance(r[0], str) or not re.match(r"^\d{4}M\d{2}$", r[0]):
            continue
        d = date(int(r[0][:4]), int(r[0][5:]), 1)
        if d < START:
            continue
        for col, (ind, com, unit) in PINK.items():
            if col not in head:
                continue
            v = r[head.index(col)]
            if isinstance(v, (int, float)):
                rows.append(["worldbank_pink", ind, com, "world", "M", d.isoformat(), float(v), unit, float(v), unit, "valid"])
    missing = [c for c in PINK if head and c not in head]
    if head is None or not rows:
        raise ValueError("schema change: Monthly Prices header not found")
    return rows, url, missing


# ---------------- USDA PSD ----------------
PSD_COMM = {"Rice, Milled": "Rice", "Wheat": "Wheat", "Corn": "Maize", "Cotton": "Cotton", "Sugar, Centrifugal": "Sugar",
            "Oilseed, Peanut": "Groundnut", "Oilseed, Soybean": "Soyabean", "Oilseed, Rapeseed": "Mustard", "Oilseed, Sunflowerseed": "Sunflower Seed",
            "Oilseed, Copra": "Copra", "Oilseed, Cottonseed": "Cotton Seed", "Sorghum": "Jowar", "Millet": "Bajra", "Coffee, Green": "Coffee",
            "Oil, Palm": "Palm oil", "Oil, Soybean": "Soybean oil", "Oil, Sunflowerseed": "Sunflower oil", "Oil, Peanut": "Groundnut oil",
            "Grapes, Fresh Table": "Grapes", "Apples, Fresh": "Apple", "Barley": "Barley"}
PSD_ATTR = {"Production": "production", "Area Harvested": "area_harvested", "Yield": "yield", "Ending Stocks": "ending_stocks",
            "Exports": "exports", "Imports": "imports", "Domestic Consumption": "consumption", "Beginning Stocks": "beginning_stocks"}
PSD_COUNTRY = {"India": "IN", "World": "world", "China": "CN", "Thailand": "TH", "Vietnam": "VN", "Pakistan": "PK", "United States": "US",
               "Brazil": "BR", "Bangladesh": "BD", "Indonesia": "ID", "Malaysia": "MY", "Australia": "AU", "Russia": "RU", "Argentina": "AR"}


def usda_psd():
    import pandas as pd
    z = zipfile.ZipFile(io.BytesIO(get("https://apps.fas.usda.gov/psdonline/downloads/psd_alldata_csv.zip", timeout=300)))
    df = pd.read_csv(z.open(z.namelist()[0]))
    need = {"Commodity_Description", "Country_Name", "Market_Year", "Attribute_Description", "Unit_Description", "Value"}
    if not need <= set(df.columns):
        raise ValueError(f"schema change: columns {list(df.columns)}")
    # PSD has no 'World' country row: world = sum over countries for additive attributes
    df = df[df.Commodity_Description.isin(PSD_COMM) & df.Attribute_Description.isin(PSD_ATTR) & (df.Market_Year >= START.year)]
    rows = []
    world = (df[df.Attribute_Description.isin(["Production", "Area Harvested", "Ending Stocks", "Exports", "Imports", "Domestic Consumption", "Beginning Stocks"])]
             .groupby(["Commodity_Description", "Market_Year", "Attribute_Description", "Unit_Description"], as_index=False)["Value"].sum())
    world["Country_Name"] = "World"
    sel = pd.concat([df[df.Country_Name.isin(PSD_COUNTRY)], world], ignore_index=True)
    for r in sel.itertuples():
        if pd.isna(r.Value):
            continue
        unit = str(r.Unit_Description).strip("() ")
        rows.append(["usda_psd", "psd_" + PSD_ATTR[r.Attribute_Description], PSD_COMM[r.Commodity_Description], PSD_COUNTRY.get(r.Country_Name, r.Country_Name),
                     "MY", date(int(r.Market_Year), 1, 1).isoformat(), float(r.Value), unit, float(r.Value), unit,
                     "estimate" if int(r.Market_Year) >= datetime.now().year - 1 else "valid"])
    return rows


# ---------------- GDELT news (fallback when the database's shared address is rate limited) ----------------
GDELT_Q = ['(onion OR rice OR paddy OR wheat OR cotton OR chilli OR turmeric OR maize OR pulses OR sugar OR "edible oil") (export OR import OR ban OR duty OR tariff OR MSP OR procurement OR "stock limit") sourcecountry:IN',
           '("Andhra Pradesh" OR Telangana) (cyclone OR flood OR drought OR heatwave OR "crop loss" OR pest OR farmers)',
           '(fertiliser OR fertilizer OR urea OR diesel OR freight OR "Red Sea" OR shipping) India (agriculture OR farmers OR prices)']


def gdelt():
    import urllib.parse
    out = []
    for i, q in enumerate(GDELT_Q):
        if i:
            time.sleep(7)                                      # GDELT asks for at most one request every 5 seconds
        u = "https://api.gdeltproject.org/api/v2/doc/doc?" + urllib.parse.urlencode(
            {"query": q, "mode": "artlist", "maxrecords": "75", "format": "json", "timespan": "1d", "sort": "datedesc"})
        j = json.loads(get(u, timeout=60) or b"{}")
        for a in j.get("articles", []):
            out.append(["gdelt_news", "news", a.get("title"), a.get("url"),
                        datetime.strptime(a["seendate"], "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc).isoformat() if a.get("seendate") else None, "unverified"])
    return out


# ---------------- holidays / festivals ----------------
def calendar():
    import holidays
    out = []
    for y in range(START.year, date.today().year + 2):
        for d, n in sorted(holidays.India(subdiv="AP", years=y, categories=("public", "optional")).items()):
            for name in n.split("; "):
                kind = "festival" if re.search(r"Sankranti|Pongal|Ugadi|Dussehra|Diwali|Id-ul|Eid|Christmas|Ganesh|Holi|Ram Navami|Muharram|Milad", name) else "holiday"
                out.append([d.isoformat(), name, kind, "AP", "python-holidays " + holidays.__version__])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="web/public/data/external")
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    obs, cal, status, events = [], [], [], []
    for sid, fn in (("fred", fred), ("worldbank_pink", pink), ("usda_psd", usda_psd), ("holidays_in", calendar), ("gdelt_news", gdelt)):
        t0 = time.time()
        try:
            res = fn()
            pub = None; note = ""
            if sid == "worldbank_pink":
                res, url, missing = res; note = url + (f"; missing columns {missing}" if missing else "")
            if sid == "holidays_in":
                cal += res; n = len(res)
            elif sid == "gdelt_news":
                events += res; n = len(res)
            else:
                obs += res; n = len(res)
                pub = max((r[5] for r in res), default=None)
            status.append({"id": sid, "ok": True, "attempt": now, "rows": n, "latest": pub, "calls": 1, "note": note, "secs": round(time.time() - t0, 1)})
            print(f"{sid}: {n} rows, latest {pub}  {note}", flush=True)
        except Exception as e:  # noqa: BLE001
            status.append({"id": sid, "ok": False, "attempt": now, "error": f"{type(e).__name__}: {str(e)[:250]}", "calls": 1})
            print(f"{sid}: FAILED {e}", flush=True)
    sys.path.insert(0, str(Path(__file__).parent))
    import relevance as REL
    series = [[c, "intl", v] for c, v in REL.INTL.items()] + [[c, "psd", v] for c, v in REL.PSD.items()] + \
             [[c, "apy", k.strip()] for k, cs in REL.APY.items() for c in cs] + [[c, "region", g] for c, gs in REL.COMPETING.items() for g in gs]
    status = [x for x in status if x["id"] != "gdelt_news" or x["ok"]]          # the database's own GDELT status is not overwritten by a CI failure
    doc = {"published_at": now, "observations": obs, "calendar": cal, "sources": status, "events": events,
           "relevance": [list(r) for r in REL.rows()], "series_map": series}
    (out / "external.json").write_text(json.dumps(doc, separators=(",", ":")))
    (out / "external_status.json").write_text(json.dumps({"published_at": now, "sources": status}, indent=1))
    print(f"wrote {len(obs)} observations, {len(cal)} calendar rows")
    if not any(s["ok"] for s in status):
        sys.exit(1)


if __name__ == "__main__":
    main()
