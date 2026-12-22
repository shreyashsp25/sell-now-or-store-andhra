"""Time-aware external features for price forecasting (Prompt 3). Not used by the production models yet: Prompt 4 trains and
tests with and without them.

Rule: a value enters a forecast-origin row only on its AVAILABILITY date, never its observation date:
  available = published_at if the database recorded it at ingestion time (live data), otherwise obs_date + LAG[source/period]
  (conservative publication delays). Every feature carries an age (days since that value became available) and a missing flag.

  features = build(crops, dates, data)                   # DataFrame (crop, date) x features, as-of joined, no look-ahead
  registry = feature_registry(features)                  # name, group, coverage, first/last date, crops covered

CLI (daily build): python pipeline/external_features.py --out web/public/data/external   (needs SUPABASE_URL / SUPABASE_ANON_KEY)
writes FEATURE_REGISTRY.json and features_latest.json (latest values per crop, for monitoring and the app's signals).
"""
import argparse, json, os, sys, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
from produce import PRODUCE  # noqa: E402
import relevance as REL  # noqa: E402

# conservative availability lags (days after the observation period START)
LAG = {("fred", "D"): 1, ("fred", "M"): 45, ("worldbank_pink", "M"): 35, ("fao_fpi", "M"): 36, ("frankfurter_ecb", "D"): 1,
       ("comtrade_india", "M"): 95, ("usda_psd", "MY"): 365, ("apy_datagov", "A"): 730, ("modis_ndvi", "S"): 24}
FESTIVALS = {"sankranti": r"Sankranti", "ugadi": r"Ugadi", "dasara": r"^Dussehra$", "diwali": r"Diwali", "eid": r"Id-ul-Fitr", "christmas": r"^Christmas$"}


def pct(cur, prev):
    """(cur - prev) / prev * 100; None when either is missing or prev is 0 (undefined, not infinite, not zero)."""
    if cur is None or prev is None or (isinstance(cur, float) and np.isnan(cur)) or (isinstance(prev, float) and np.isnan(prev)) or prev == 0:
        return None
    return (cur - prev) / abs(prev) * 100.0


def pct_series(cur: pd.Series, prev: pd.Series) -> pd.Series:
    prev = prev.where(prev != 0)
    return (cur - prev) / prev.abs() * 100.0


# ---------------- loading ----------------
def _rest(table, params, url, key, page=1000):
    out, off = [], 0
    while True:
        q = urllib.parse.urlencode({**params, "limit": page, "offset": off})
        req = urllib.request.Request(f"{url}/rest/v1/{table}?{q}", headers={"apikey": key, "Authorization": f"Bearer {key}"})
        chunk = json.load(urllib.request.urlopen(req, timeout=120))
        out += chunk
        if len(chunk) < page:
            return out
        off += page


def load(url, key):
    obs = pd.DataFrame(_rest("ext_observations", {"select": "source_id,indicator,commodity,geo,period,obs_date,value,unit,published_at,ingested_at,status",
                                                    "order": "source_id,indicator,commodity,geo,obs_date"}, url, key))
    wx = pd.DataFrame(_rest("weather_daily", {"select": "geo,day,is_forecast,tmax,tmin,rain,rh,et0,soil_moist", "is_forecast": "eq.false",
                                               "order": "geo,day"}, url, key))
    cal = pd.DataFrame(_rest("calendar_events", {"select": "day,name,kind", "order": "day"}, url, key))
    ev = pd.DataFrame(_rest("ext_events", {"select": "published_at,event_type,status,verification,commodities", "order": "published_at"}, url, key))
    pol = pd.DataFrame(_rest("trade_policy", {"select": "commodity,measure,new_value,unit,announced,effective,expiry,status", "order": "effective"}, url, key))
    return {"obs": obs, "weather": wx, "calendar": cal, "events": ev, "policy": pol}


def availability(obs: pd.DataFrame) -> pd.DataFrame:
    """Adds 'avail' (date the value could first be known). Live rows use the time the database first stored them when
    that is later than the conservative lag; backfilled history (stored long after publication) uses the lag."""
    o = obs.copy()
    o["obs_date"] = pd.to_datetime(o["obs_date"])
    lag = o.apply(lambda r: LAG.get((r.source_id, r.period), 1 if r.period == "D" else 31), axis=1)
    o["avail"] = o["obs_date"] + pd.to_timedelta(lag, unit="D")
    return o


def asof(series: pd.DataFrame, dates: pd.DatetimeIndex, dropna: bool = True) -> pd.DataFrame:
    """series: columns avail, value (one indicator). Returns per date: latest value available on/before the date and its age."""
    s = (series.dropna(subset=["value"]) if dropna else series).copy()
    s["avail"] = pd.to_datetime(s["avail"]).astype("datetime64[ns]"); s["obs_date"] = pd.to_datetime(s["obs_date"]).astype("datetime64[ns]")
    s = s.sort_values("avail").drop_duplicates("avail", keep="last")
    left = pd.DataFrame({"date": pd.DatetimeIndex(dates).astype("datetime64[ns]")})
    m = pd.merge_asof(left, s[["avail", "value", "obs_date"]].rename(columns={"avail": "date_av"}), left_on="date", right_on="date_av", direction="backward")
    m["age"] = (m["date"] - m["date_av"]).dt.days
    return m.set_index("date")[["value", "age", "obs_date"]]


def _ind(o, source, indicator, commodity="", geo=None):
    x = o[(o.source_id == source) & (o.indicator == indicator) & (o.commodity == commodity)]
    if geo is not None:
        x = x[x.geo == geo]
    return x


def monthly_change_features(x: pd.DataFrame, dates, name):
    """Level (as of), 1/3/12-month % change computed only from values available at each date."""
    out = pd.DataFrame(index=dates)
    if x.empty:
        return out
    x = x.sort_values("obs_date")
    a = asof(x, dates)
    out[name] = a["value"]; out[name + "_age"] = a["age"]
    hist = x.set_index("obs_date")["value"]
    for k, lab in ((1, "1m"), (3, "3m"), (12, "12m")):
        prev_dates = (a["obs_date"] - pd.DateOffset(months=k))
        prev = prev_dates.map(lambda d: hist.get(d, np.nan) if pd.notna(d) else np.nan)
        out[f"{name}_chg_{lab}"] = pct_series(a["value"], prev.astype(float))
    return out


# ---------------- build ----------------
def build(crops, dates, data):
    dates = pd.DatetimeIndex(sorted(set(pd.to_datetime(dates)))).astype("datetime64[ns]")
    o = availability(data["obs"]) if len(data["obs"]) else pd.DataFrame(columns=["source_id", "indicator", "commodity", "geo", "period", "obs_date", "value", "avail"])
    shared = pd.DataFrame(index=dates)
    # currency, energy, fertiliser (crop-independent, used where relevant)
    for src, ind, name in (("frankfurter_ecb", "fx_inr_per_usd", "fx_usd_inr"), ("fred", "fx_inr_per_usd_fed", "fx_usd_inr_fed"),
                           ("fred", "crude_brent_usd_bbl", "brent")):
        x = _ind(o, src, ind)
        if not x.empty:
            a = asof(x, dates); shared[name] = a["value"]; shared[name + "_age"] = a["age"]
            v = x.set_index("obs_date")["value"].sort_index()
            m30 = v.rolling("30D").mean(); m30.index = m30.index + pd.Timedelta(days=LAG.get((src, "D"), 1))
            mm = m30.rename("v").reset_index().rename(columns={"obs_date": "d"}); mm["d"] = mm["d"].astype("datetime64[ns]")
            back = pd.DataFrame({"d": (dates - pd.Timedelta(days=30)).astype("datetime64[ns]")})
            shared[name + "_chg_30d"] = pct_series(shared[name], pd.Series(pd.merge_asof(back, mm.sort_values("d"), on="d")["v"].values, index=dates))
    for com, name in (("Urea", "urea"), ("DAP", "dap"), ("MOP", "mop")):
        shared = shared.join(monthly_change_features(_ind(o, "worldbank_pink", "wb_price", com), dates, f"wb_{name}_usd_t"))
    shared = shared.join(monthly_change_features(_ind(o, "worldbank_pink", "wb_crude_brent"), dates, "wb_brent_usd_bbl"))
    for ind in ("fao_food_price_index", "fao_cereals_price_index", "fao_oils_price_index", "fao_sugar_price_index"):
        shared = shared.join(monthly_change_features(_ind(o, "fao_fpi", ind, "", "world"), dates, ind))
    shared = shared.join(monthly_change_features(_ind(o, "fred", "cpi_india_all_items", "", "IN"), dates, "cpi_india"))
    # calendar: days to the next / since the last festival (dates are known in advance; no leakage)
    cal = data["calendar"]
    if len(cal):
        cal = cal.assign(day=pd.to_datetime(cal["day"]))
        for key, rx in FESTIVALS.items():
            d = np.sort(cal[cal["name"].str.contains(rx, regex=True)]["day"].unique())
            if len(d):
                idx = np.searchsorted(d, dates.values, side="left")
                nxt = np.where(idx < len(d), (d[np.minimum(idx, len(d) - 1)] - dates.values) / np.timedelta64(1, "D"), np.nan)
                prv = np.where(idx > 0, (dates.values - d[np.maximum(idx - 1, 0)]) / np.timedelta64(1, "D"), np.nan)
                shared[f"days_to_{key}"] = nxt; shared[f"days_since_{key}"] = prv
    frames = []
    wx = data["weather"]
    if len(wx):
        wx = wx.assign(day=pd.to_datetime(wx["day"]))
    for crop in crops:
        f = shared.copy()
        rel = {g for c, g, _ in REL.rows() if c == crop}
        ic = REL.INTL.get(crop)
        if ic and "intl_price" in rel:
            x = _ind(o, "worldbank_pink", "wb_price", ic)
            if x.empty:
                x = _ind(o, "worldbank_pink", "wb_price_oil", ic)
            f = f.join(monthly_change_features(x, dates, "intl_price_usd"))
            if "fx_usd_inr" in f and "intl_price_usd" in f:
                f["intl_price_inr"] = f["intl_price_usd"] * f["fx_usd_inr"]           # both as of the same date
        pc = REL.PSD.get(crop)
        if pc and "production_india" in rel:
            for attr in ("production", "ending_stocks", "exports", "imports", "area_harvested", "yield", "consumption"):
                for geo in ("IN", "world"):
                    x = _ind(o, "usda_psd", "psd_" + attr, pc, geo)
                    if x.empty:
                        continue
                    a = asof(x, dates)
                    f[f"psd_{attr}_{geo}"] = a["value"]
                    prev = x.set_index("obs_date")["value"]
                    pr = a["obs_date"].map(lambda d: prev.get(d - pd.DateOffset(years=1), np.nan) if pd.notna(d) else np.nan).astype(float)
                    f[f"psd_{attr}_{geo}_yoy"] = pct_series(a["value"], pr)
            if {"psd_ending_stocks_IN", "psd_consumption_IN"} <= set(f.columns):
                f["psd_stock_to_use_IN"] = f["psd_ending_stocks_IN"] / f["psd_consumption_IN"].where(f["psd_consumption_IN"] != 0)
        # AP district production -> state totals, yield, growth, deviation from the 5 earlier years
        apy_names = [k for k, v in REL.APY.items() if crop in v]
        if apy_names and "production_ap" in rel:
            x = o[(o.source_id == "apy_datagov") & (o.commodity.str.strip().isin([n.strip() for n in apy_names]))]
            if not x.empty:
                prod = x[x.indicator.str.startswith("production_")].groupby("obs_date")["value"].sum()
                area = x[x.indicator.str.startswith("area_ha_")].groupby("obs_date")["value"].sum()
                y = pd.DataFrame({"prod": prod, "area": area}).sort_index()
                y["yield"] = y["prod"] / y["area"].where(y["area"] > 0)
                y["prod_yoy"] = pct_series(y["prod"], y["prod"].shift(1))
                y["area_yoy"] = pct_series(y["area"], y["area"].shift(1))
                y["yield_yoy"] = pct_series(y["yield"], y["yield"].shift(1))
                y["yield_dev_5y"] = pct_series(y["yield"], y["yield"].shift(1).rolling(5, min_periods=3).mean())
                y["avail"] = y.index + pd.Timedelta(days=LAG[("apy_datagov", "A")])
                for col in ("prod", "area", "yield", "prod_yoy", "area_yoy", "yield_yoy", "yield_dev_5y"):
                    s = y[[col, "avail"]].rename(columns={col: "value"}).reset_index()
                    a = asof(s, dates)
                    f[f"ap_{col}"] = a["value"]
                f["ap_production_age"] = asof(y[["prod", "avail"]].rename(columns={"prod": "value"}).reset_index(), dates)["age"]
        # AP Season and Crop Reports (DES): state values per season, only rows that passed the parser checks. Available from
        # the report's real publication date (published_at), never earlier. Growth = change against the previous report
        # year; dev5 = against the 'preceding 5 years' average printed in the same report.
        scr_names = [k for k, v in REL.SCR.items() if crop in v]
        x = o[(o.source_id == "ap_scr") & (o.geo == "AP") & (o.commodity.isin(scr_names))] if {"status", "published_at"} <= set(o.columns) else o.iloc[0:0]
        x = x[x.status == "valid"] if len(x) else x
        if len(x):
            for kind, short in (("production", "prod"), ("yield", "yield"), ("area", "area")):
                for season in ("kharif", "rabi", "total"):
                    cur = x[x.indicator == f"scr_{kind}_{season}"]
                    if cur.empty:
                        continue
                    avg = x[x.indicator == f"scr_{kind}_{season}_avg5"].groupby("obs_date")["value"].sum()
                    d = cur.groupby("obs_date").agg(value=("value", "sum"), pub=("published_at", "max")).sort_index()
                    d.index = pd.to_datetime(d.index)
                    avg.index = pd.to_datetime(avg.index)
                    d["avail"] = pd.to_datetime(d["pub"], utc=True).dt.tz_localize(None).dt.normalize()
                    d = d.dropna(subset=["avail"])                         # no publication date -> not usable
                    prev = d["value"].reindex(d.index - pd.DateOffset(years=1)).values
                    d["yoy"] = [pct(c, p) for c, p in zip(d["value"], prev)]
                    d["dev5"] = [pct(c, avg.get(i, np.nan)) for i, c in zip(d.index, d["value"])]
                    for col, nm in (("value", ""), ("yoy", "_yoy"), ("dev5", "_dev5")):
                        a = asof(d[[col, "avail"]].rename(columns={col: "value"}).reset_index(names="obs_date"), dates)
                        f[f"scr_{short}_{season}{nm}"] = a["value"]
                    if kind == "production" and season == "total":
                        f["scr_age"] = asof(d[["value", "avail"]].reset_index(names="obs_date"), dates)["age"]
        # trade flows (Comtrade monthly, value and weight kept apart; growth rates; 12-month rolling sums)
        if "trade_flows" in rel:
            for flow in ("x", "m"):
                for kind, unit in (("value_usd", "USD"), ("qty_kg", "kg")):
                    x = o[(o.source_id == "comtrade_india") & (o.commodity == crop) & (o.indicator.str.startswith(f"trade_{flow}_{kind}"))]
                    if x.empty:
                        continue
                    mth = x.groupby("obs_date")["value"].sum().sort_index()     # several HS codes per crop are added (same unit)
                    mth = mth.asfreq("MS")                                       # missing months stay missing (NaN), never 0
                    d = pd.DataFrame({"v": mth})
                    d["mom"] = pct_series(d["v"], d["v"].shift(1))
                    d["yoy"] = pct_series(d["v"], d["v"].shift(12))
                    d["r3"] = d["v"].rolling(3, min_periods=3).sum(); d["r3_yoy"] = pct_series(d["r3"], d["r3"].shift(12))
                    d["r12"] = d["v"].rolling(12, min_periods=12).sum(); d["r12_yoy"] = pct_series(d["r12"], d["r12"].shift(12))
                    d["avail"] = d.index + pd.Timedelta(days=LAG[("comtrade_india", "M")])
                    nm = f"trade_{'exp' if flow == 'x' else 'imp'}_{kind}"
                    for col in ("v", "mom", "yoy", "r3_yoy", "r12", "r12_yoy"):
                        a = asof(d[[col, "avail"]].rename(columns={col: "value"}).reset_index(names="obs_date"), dates, dropna=(col == "v"))
                        f[f"{nm}_{col}"] = a["value"]
            if "trade_exp_qty_kg_r12" in f and "trade_imp_qty_kg_r12" in f:
                f["trade_net_exp_qty_kg_r12"] = f["trade_exp_qty_kg_r12"] - f["trade_imp_qty_kg_r12"]
        # local weather (old districts mean) and competing regions: 7/30-day sums and anomalies vs earlier years only
        if len(wx):
            for label, geos in (("ap", [g for g in wx.geo.unique() if g.startswith("D:")]), ("comp", REL.COMPETING.get(crop, []))):
                w = wx[wx.geo.isin(geos)]
                if w.empty or (label == "comp" and "weather_competing" not in rel):
                    continue
                dd = w.groupby("day")[["rain", "tmax", "et0", "soil_moist"]].mean().asfreq("D")
                r7, r30 = dd["rain"].rolling(7, min_periods=6).sum(), dd["rain"].rolling(30, min_periods=27).sum()
                doy = dd.index.dayofyear
                clim = pd.Series(np.nan, index=dd.index)
                for yr in sorted(set(dd.index.year)):                       # climatology from EARLIER years only
                    past = r30[dd.index.year < yr]
                    if past.notna().sum() < 300:
                        continue
                    mean_doy = past.groupby(past.index.dayofyear).mean()
                    cur = dd.index.year == yr
                    clim[cur] = mean_doy.reindex(doy[cur]).values
                feat = pd.DataFrame({f"wx_{label}_rain7": r7, f"wx_{label}_rain30": r30, f"wx_{label}_rain30_anom": r30 - clim,
                                     f"wx_{label}_tmax7": dd["tmax"].rolling(7, min_periods=6).mean(),
                                     f"wx_{label}_heat_days7": (dd["tmax"] >= 40).astype(float).rolling(7, min_periods=6).sum(),
                                     f"wx_{label}_soil_moist": dd["soil_moist"]})
                feat.index = feat.index + pd.Timedelta(days=1)                # observed day d is known on d + 1
                f = f.join(feat.reindex(dates))
        # satellite vegetation (MODIS NDVI, 16-day, cloud-masked district windows): AP mean and anomaly vs earlier years
        if "ndvi" in rel:
            x = o[(o.source_id == "modis_ndvi") & (o.indicator == "ndvi") & (o.geo.str.startswith("D:"))]
            if not x.empty:
                v = x.assign(obs_date=pd.to_datetime(x.obs_date)).groupby("obs_date")["value"].mean().sort_index()
                d = pd.DataFrame({"value": v})
                d["doy"] = d.index.dayofyear; d["yr"] = d.index.year
                d["clim"] = [d[(d.doy == r.doy) & (d.yr < r.yr)]["value"].mean() if (d[(d.doy == r.doy) & (d.yr < r.yr)].shape[0] >= 3) else np.nan
                             for r in d.itertuples()]
                d["anom"] = d["value"] - d["clim"]
                d["avail"] = d.index + pd.Timedelta(days=LAG[("modis_ndvi", "S")])
                for col, nm in (("value", "ndvi_ap"), ("anom", "ndvi_ap_anom")):
                    a = asof(d[[col, "avail"]].rename(columns={col: "value"}).reset_index(names="obs_date"), dates, dropna=(col == "value"))
                    f[nm] = a["value"]
                f["ndvi_ap_age"] = asof(d[["value", "avail"]].reset_index(names="obs_date"), dates)["age"]
        # policy and news (as of each date; announcement/publication time is the availability time)
        pol = data["policy"]
        if len(pol):
            p = pol[pol.commodity == crop].copy()
            if len(p):
                p["effective"] = pd.to_datetime(p["effective"]); p["announced"] = pd.to_datetime(p["announced"])
                p["expiry"] = pd.to_datetime(p["expiry"])
                for m in ("export_ban", "export_duty", "import_tariff", "stock_limit", "mep"):
                    q = p[p.measure == m]
                    if q.empty:
                        continue
                    act = np.zeros(len(dates)); val = np.full(len(dates), np.nan); since = np.full(len(dates), np.nan)
                    for r in q.itertuples():
                        known = dates >= (r.announced if pd.notna(r.announced) else r.effective)
                        on = known & (dates >= r.effective) & ((dates <= r.expiry) if pd.notna(r.expiry) else True) & (r.status not in ("withdrawn", "proposed"))
                        act = np.where(on, 1, act); val = np.where(on, r.new_value if r.new_value is not None else np.nan, val)
                        since = np.where(known, (dates - r.effective).days, since)
                    f[f"pol_{m}_active"] = act; f[f"pol_{m}_value"] = val; f[f"pol_{m}_days_since_change"] = since
        ev = data["events"]
        if len(ev):
            e = ev[ev.commodities.apply(lambda c: crop in (c or []))].copy()
            if len(e):
                e["t"] = pd.to_datetime(e["published_at"], utc=True).dt.tz_localize(None).dt.normalize().astype("datetime64[ns]")
                # verified developments only: rumours, unverified news and rejected duplicates are not counted
                e = e[(e.status != "rumour") & (~e.verification.isin(["unverified", "rejected"]))]
                for typ, rx in (("trade", "export|import|mep"), ("supply", "cyclone|flood|drought|heatwave|pest|hail"), ("policy", "msp|procurement|stock")):
                    hit = e[e.event_type.str.contains(rx)]
                    if hit.empty:                 # no verified event of this kind for the crop: no feature (not a column of zeros)
                        continue
                    cnt = hit.groupby("t").size()
                    full = cnt.reindex(pd.date_range(min(dates.min(), cnt.index.min() if len(cnt) else dates.min()), dates.max(), freq="D"), fill_value=0)
                    v = full.rolling(30, min_periods=1).sum().reindex(dates)
                    # before the event feeds existed a zero count would be a made-up "no news": missing instead
                    start = pd.to_datetime(ev["published_at"], utc=True).min().tz_localize(None).normalize()
                    f[f"news_{typ}_30d"] = v.where(v.index >= start + pd.Timedelta(days=30)).values
        f["crop"] = crop
        frames.append(f.reset_index(names="date"))
    out = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
    return out


GROUP_OF = [("fx_", "fx"), ("brent", "fuel_transport"), ("wb_urea", "fertiliser_cost"), ("wb_dap", "fertiliser_cost"), ("wb_mop", "fertiliser_cost"),
            ("fao_", "intl_price"), ("intl_price", "intl_price"), ("cpi_", "economy"), ("days_", "calendar"), ("psd_", "production_india"),
            ("ap_", "production_ap"), ("trade_", "trade_flows"), ("wx_ap", "weather_local"), ("wx_comp", "weather_competing"),
            ("pol_", "trade_policy"), ("news_", "news_events"), ("ndvi_", "satellite"), ("wb_brent", "fuel_transport"), ("wb_crude", "fuel_transport"), ("scr_", "production_ap")]

# feature families whose source stopped updating: kept for history only, never to be read as current
STALE = {"ap_": "APY (data.gov.in) district data ends in crop year 2015-16; values after that are carried forward, not new"}


def feature_registry(feat: pd.DataFrame):
    reg = []
    for col in [c for c in feat.columns if c not in ("crop", "date")]:
        s = feat[["crop", "date", col]].dropna(subset=[col])
        reg.append({"name": col, "group": next((g for p, g in GROUP_OF if col.startswith(p)), "other"),
                    "rows_with_value": int(len(s)), "share_with_value": round(len(s) / max(len(feat), 1), 3),
                    "crops": int(s["crop"].nunique()), "first": str(s["date"].min().date()) if len(s) else None,
                    "last": str(s["date"].max().date()) if len(s) else None,
                    "leakage_rule": "as-of join on availability date (publication date where recorded, else obs_date + lag); age column where applicable",
                    "freshness_note": next((n for p, n in STALE.items() if col.startswith(p)), None)})
    return reg


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="web/public/data/external")
    ap.add_argument("--from", dest="start", default="2016-01-01")
    a = ap.parse_args()
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"]
    data = load(url, key)
    dates = pd.date_range(a.start, date.today(), freq="W-MON")       # weekly grid for the registry; training uses daily origins
    crops = list(PRODUCE)
    feat = build(crops, dates, data)
    reg = feature_registry(feat)
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    (out / "FEATURE_REGISTRY.json").write_text(json.dumps({"generated": now, "grid": "weekly (Mondays) since " + a.start,
                                                           "crops": len(crops), "features": reg,
                                                           "observations": int(len(data["obs"])), "weather_rows": int(len(data["weather"]))}, indent=1))
    last = feat[feat["date"] == feat["date"].max()].set_index("crop")
    latest = {c: {k: (None if pd.isna(v) else round(float(v), 4)) for k, v in row.items() if k != "date"} for c, row in last.iterrows()}
    (out / "features_latest.json").write_text(json.dumps({"generated": now, "date": str(feat["date"].max().date()), "crops": latest}, separators=(",", ":")))
    print(f"{len(reg)} features, {sum(1 for r in reg if r['rows_with_value'] > 0)} with data, {len(crops)} crops, grid {len(dates)} weeks")


if __name__ == "__main__":
    main()
