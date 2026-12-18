"""
Daily model build for the Mandi Desk app.

1. Reads the stored weekly prices (data/, made by Notebooks 1-6) and the live Agmarknet prices that Supabase
   collects twice a day (public table, read with the public key).
2. Retrains the farmer forecast for every crop (same recipe as the research dashboard: HistGradientBoosting
   quantile models on price-vs-normal, season and district, with a conformal width correction checked on later years).
3. Exports, per crop, the trained trees and the small tables the app needs, as JSON. The app evaluates the trees
   itself (web/src/lib/forecast.ts), so a forecast is instant and works offline once the crop is loaded.
4. Checks that the exported trees give exactly the same numbers as scikit-learn.

Run:  python pipeline/build_models.py --out web/public/data
Env:  SUPABASE_URL, SUPABASE_ANON_KEY  (optional; without them only the stored data is used)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
sys.path.insert(0, str(ROOT / "notebooks"))
sys.path.insert(0, str(ROOT / "pipeline"))
from apconfig import CROPS  # noqa: E402
from produce import PRODUCE  # noqa: E402
import msp as MSPS  # noqa: E402
import storage_science as SS  # noqa: E402
import short_term as ST  # noqa: E402
import weather as WX  # noqa: E402

CROP_GROUP = {c: v[1] for c, v in PRODUCE.items()}
PERISHABLE = [c for c, v in PRODUCE.items() if v[2]]
ICON = {c: v[3] for c, v in PRODUCE.items()}

H = [4, 8, 12]
QS = [0.1, 0.5, 0.9]
FARMER_X = ["dev", "sin", "cos", "dcode"]
FIXTURE_CROPS = ["Onion", "Paddy", "Tomato", "Dry Chillies"]

TELUGU = {c: v[0] for c, v in PRODUCE.items()}
DISTRICT_TE = {"Anantapur": "అనంతపురం", "Chittor": "చిత్తూరు", "Cuddapah": "కడప", "East Godavari": "తూర్పు గోదావరి",
               "Guntur": "గుంటూరు", "Krishna": "కృష్ణా", "Kurnool": "కర్నూలు", "Nellore": "నెల్లూరు",
               "Prakasam": "ప్రకాశం", "Srikakulam": "శ్రీకాకుళం", "Vijayanagaram": "విజయనగరం",
               "Visakhapatnam": "విశాఖపట్నం", "West Godavari": "పశ్చిమ గోదావరి"}
# storage presets: loss % per month, rent Rs/q/month, interest % per year (same as Notebook 6)
# Storage costs come from pipeline/storage_science.py (sources there). This old-format table ([loss %/month,
# rent Rs/q/month, interest %/yr]) stays in index.json for app versions installed before crop-specific costs.
STORAGE_SETS = {kind: {o: list(v[:3]) for o, v in SS.options_for(kind, crop).items()}
                for kind, crop in (("Durable", "Paddy"), ("Dry chillies", "Dry Chillies"), ("Onion", "Onion"), ("Potato", "Potato"))}
NEW_TO_OLD = {
    "srikakulam": "Srikakulam", "parvathipurammanyam": "Vijayanagaram", "vizianagaram": "Vijayanagaram",
    "vijayanagaram": "Vijayanagaram", "allurisitharamaraju": "Visakhapatnam", "visakhapatnam": "Visakhapatnam",
    "anakapalli": "Visakhapatnam", "anakapally": "Visakhapatnam", "kakinada": "East Godavari",
    "eastgodavari": "East Godavari", "drbraambedkarkonaseema": "East Godavari", "drbrambedkarkonaseema": "East Godavari", "drbrakonaseema": "East Godavari",
    "konaseema": "East Godavari", "polavaram": "East Godavari", "eluru": "West Godavari", "westgodavari": "West Godavari",
    "ntr": "Krishna", "krishna": "Krishna", "palnadu": "Guntur", "guntur": "Guntur", "bapatla": "Guntur",
    "prakasam": "Prakasam", "markapuram": "Prakasam", "spsnellore": "Nellore", "spsrnellore": "Nellore", "sripottisriramulunellore": "Nellore",
    "nellore": "Nellore", "kurnool": "Kurnool", "nandyal": "Kurnool", "ananthapuramu": "Anantapur",
    "anantapuramu": "Anantapur", "anantapur": "Anantapur", "srisathyasai": "Anantapur", "ysrkadapa": "Cuddapah",
    "kadapa": "Cuddapah", "cuddapah": "Cuddapah", "annamayya": "Chittor", "tirupathi": "Chittor",
    "tirupati": "Chittor", "chittor": "Chittor", "chittoor": "Chittor", "madanapalle": "Chittor",
}


# NEW_TO_OLD is only the fallback for a whole new district (its largest older part, by LGD mandal membership:
# Polavaram 11/11 East Godavari, Annamayya 19/25 Chittoor, Bapatla 12/20 Guntur, Tirupati 20/36 Chittoor). Records are first
# placed by their market (master_old below): market -> LGD mandal -> the mandal's district before 2022.
_MASTER_OLD = None


def master_old():
    """Agmarknet market name (normalised) -> 13-scheme district, from the master data (pipeline/master_data.py)."""
    global _MASTER_OLD
    if _MASTER_OLD is None:
        f = Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "master_full.json"
        _MASTER_OLD = {}
        if f.exists():
            j = json.loads(f.read_text())
            mand = {m[0]: m[3] for m in j["mandals"]}
            mk = {m["id"]: (mand.get(m["mandal"]) if m.get("mandal") else None) or (m["old"][0] if len(m["old"]) == 1 else None) for m in j["markets"]}
            seen = {}
            for name, mid in j["market_aliases"]:
                k = norm(name.split("|")[0])
                o = {"VISAKHAPATANAM": "Visakhapatnam", "SPSR NELLORE": "Nellore", "Y.S.R.": "Cuddapah", "ANANTAPUR": "Anantapur",
                     "CHITTOOR": "Chittor", "VIZIANAGARAM": "Vijayanagaram"}.get(str(mk.get(mid)), mk.get(mid))
                if o and isinstance(o, str) and o.isupper():
                    o = o.title()
                if k in seen and seen[k] != o:
                    seen[k] = None                      # one name used in two places (Rompicherla): decide by district
                else:
                    seen[k] = o
            _MASTER_OLD = {k: v for k, v in seen.items() if v}
    return _MASTER_OLD


def norm(s):
    s = re.sub(r"\s+apmc$", "", str(s).strip().lower())
    return re.sub(r"[^a-z0-9]", "", s)


def slug(c):
    return re.sub(r"[^a-z0-9]+", "-", c.lower()).strip("-")


# ------------------------------------------------------------------ live prices
def fetch_live(panel_last):
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_ANON_KEY", "")
    if not url or not key:
        print("No SUPABASE_URL/SUPABASE_ANON_KEY: stored data only")
        return pd.DataFrame()
    import urllib.request
    rows, start = [], 0
    q = f"select=crop,district,market,week,price,n_reports,last_day&week=gte.{panel_last}&order=week"
    while True:
        for attempt in range(4):
            try:
                req = urllib.request.Request(f"{url}/rest/v1/mandi_weekly?{q}", headers={
                    "apikey": key, "Authorization": f"Bearer {key}", "Range-Unit": "items",
                    "Range": f"{start}-{start + 999}"})
                chunk = json.load(urllib.request.urlopen(req, timeout=60))
                break
            except Exception as e:  # noqa: BLE001
                if attempt == 3:
                    print("Live prices unavailable:", e)
                    return pd.DataFrame()
                time.sleep(5 * (attempt + 1))
        rows += chunk
        if len(chunk) < 1000:
            break
        start += 1000
    w = pd.DataFrame(rows)
    if w.empty:
        return w
    w["week"] = pd.to_datetime(w["week"])
    w["last_day"] = pd.to_datetime(w["last_day"])
    w["price"] = w["price"].astype(float)
    return w


def fetch_reports(since):
    """Prices told by farmers in the app and approved by an admin (weekly medians; no names). They fill weeks and
    mandis the government feed misses. Same filters as the feed apply afterwards (0.3-3.5x the crop's usual price)."""
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_ANON_KEY", "")
    if not url or not key:
        return pd.DataFrame()
    import urllib.request
    try:
        req = urllib.request.Request(f"{url}/rest/v1/rpc/farmer_reports_weekly", data=json.dumps({"since": since}).encode(),
                                     headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        rows = json.load(urllib.request.urlopen(req, timeout=60))
    except Exception as e:  # noqa: BLE001  (older database without the function: carry on without reports)
        print("Farmer reports unavailable:", str(e)[:120])
        return pd.DataFrame()
    r = pd.DataFrame(rows)
    if r.empty:
        return r
    r["week"] = pd.to_datetime(r["week"])
    r["last_day"] = pd.to_datetime(r["last_day"])
    r["price"] = r["price"].astype(float)
    r["market_key"] = r["market"].map(norm)
    r["old_district"] = r["district"]          # the app stores the model district already
    return r[["crop", "district", "market", "week", "price", "n_reports", "last_day", "market_key", "old_district"]]


# ------------------------------------------------------------------ training (same recipe as dashboard/app.py)
def district_table(panel, crop, live_w):
    d = (panel[panel["commodity"] == crop].groupby(["week", "district"])["price_filled"]
         .median().unstack().sort_index())
    if live_w is not None and len(live_w):
        lv = live_w.groupby(["week", "old_district"])["price"].median().unstack()
        lv = lv[[c for c in lv.columns if c in d.columns]]
        lv = lv[lv.index > d.index.max()]
        if len(lv):
            d = pd.concat([d, lv]).sort_index()
            full = pd.date_range(d.index.min(), d.index.max(), freq="W-MON")
            d = d.reindex(full)
            recent = d.index > full[-1] - pd.Timedelta(weeks=len(lv) + 8)
            d.loc[recent] = d.loc[recent].interpolate(limit=4, limit_area="inside")
    return d


def farmer_frame(d):
    parts = []
    for dist in d.columns:
        s = d[dist]
        ref = s.shift(1).rolling(52, min_periods=26).median()
        f = pd.DataFrame({"district": dist, "week": s.index, "P": s.values, "dev": np.log(s / ref).values})
        for h in H:
            f[f"t{h}"] = np.log(s.shift(-h) / s).values
        parts.append(f)
    f = pd.concat(parts).dropna(subset=["P", "dev"])
    woy = f["week"].dt.isocalendar().week.astype(int).clip(1, 52)
    f["woy"] = woy
    f["sin"], f["cos"] = np.sin(2 * np.pi * woy / 52), np.cos(2 * np.pi * woy / 52)
    f["dcode"] = f["district"].map({c: i for i, c in enumerate(d.columns)})
    return f


def train(panel, crop, cut, live_w):
    d = district_table(panel, crop, live_w)
    f = farmer_frame(d)
    leaf = int(np.clip(len(f) // 40, 20, 200))

    def fit(rows, h, q):
        return HistGradientBoostingRegressor(loss="quantile", quantile=q, max_iter=200, learning_rate=0.03,
                                             max_leaf_nodes=7, min_samples_leaf=leaf, categorical_features=[3],
                                             random_state=0).fit(rows[FARMER_X], rows[f"t{h}"])

    models, adj, check, cal_rows = {}, {}, {}, {}
    for h in H:
        rows = f.dropna(subset=[f"t{h}"])
        early, cal = rows[rows["week"] < cut], rows[rows["week"] >= cut]
        mid = fit(early, h, 0.5).predict(cal[FARMER_X])
        lo, hi = fit(early, h, 0.1).predict(cal[FARMER_X]), fit(early, h, 0.9).predict(cal[FARMER_X])
        y = cal[f"t{h}"].to_numpy()
        adj[h] = max(0.0, float(np.quantile(np.maximum(lo - y, y - hi), 0.8))) if len(y) else 0.0
        seas = early.groupby(["district", "woy"])[f"t{h}"].median()
        base = pd.Series([seas.get((dd, w), np.nan) for dd, w in zip(cal["district"], cal["woy"])]).fillna(early[f"t{h}"].median())
        check[h] = dict(n=int(len(y)), mae=float(np.mean(np.abs(mid - y))) if len(y) else None,
                        mae_seasonal=float(np.mean(np.abs(base.to_numpy() - y))) if len(y) else None,
                        mae_nochange=float(np.mean(np.abs(y))) if len(y) else None,
                        coverage=float(np.mean((y >= lo - adj[h]) & (y <= hi + adj[h]))) if len(y) else None)
        cal_rows[h] = pd.DataFrame({"week": cal["week"].to_numpy(), "district": cal["district"].to_numpy(), "P": cal["P"].to_numpy(),
                                    "y": y, "mid": mid, "q10": lo - adj[h], "q90": hi + adj[h]})
        models[h] = {q: fit(rows, h, q) for q in QS}
    yearly = np.log(d.median(axis=1)).groupby(d.index.year).median().dropna()
    growth = float(np.polyfit(yearly.index, yearly.values, 1)[0]) if len(yearly) >= 3 else 0.0
    season = f.groupby(["district", "woy"])["dev"].median()
    return dict(models=models, adj=adj, d=d, growth=growth, season=season, codes=list(d.columns), check=check, f=f, cal=cal_rows)


# ------------------------------------------------------------------ the app's sell-or-store rule, tested on unseen years
MIN_GAIN_SHARE, MIN_CHANCE = 0.01, 0.6        # same constants as web/src/lib/forecast.ts


def chance_above(q10, q50, q90, thr):
    """Vectorised version of forecast.ts chanceAbove (piecewise-linear quantiles between the 0.5% and 99.5% levels)."""
    q = np.sort(np.stack([q10, q50, q90]), axis=0)
    a, m, b = q
    u = np.linspace(0.005, 0.995, 4001)[:, None]
    Q = np.where(u < 0.5, m - (0.5 - u) / 0.4 * (m - a), m + (u - 0.5) / 0.4 * (b - m))
    return (Q > thr).mean(axis=0)


def backtest_safe(fm, harvest, cost):
    """Decisions at harvest time in years after the cut (never used for training): what the app's rule would have
    earned, versus selling at harvest. Costs: the crop's main storage setting, with the loss changed by the season's
    normal weather in each district (weather.seasonal_mult) and by how damage grows with storage time."""
    loss, rent, rate = cost[0] / 100, cost[1], cost[2] / 100
    wkind, growth = (cost[3], cost[6]) if len(cost) > 6 else (None, {h: 1.0 for h in H})
    frames = []
    for h in H:
        c = fm["cal"][h]
        frames.append(c.set_index(["week", "district"]).add_suffix(f"_{h}"))
    ev = pd.concat(frames, axis=1, join="inner").reset_index()
    ev = ev[ev["week"].dt.month.isin(harvest)]
    if len(ev) < 20:
        return None
    P = ev[f"P_{H[0]}"].to_numpy()
    normals = json.loads(WX.NORMALS.read_text()) if wkind else None
    G, C, R = [], [], []
    for h in H:
        m = h / 4.345
        if wkind:
            wm = np.array([WX.seasonal_mult(normals, wkind, d, w.date(), h) for d, w in zip(ev["district"], ev["week"])])
        else:
            wm = 1.0
        lh = np.minimum(0.5, loss * wm * growth[h])
        net = lambda lc, lh=lh: P * np.exp(lc) * (1 - lh) ** m - rent * m - P * rate * h / 52 - P
        be = np.log((P + rent * m + P * rate * h / 52) / (P * (1 - lh) ** m))
        G.append(net(ev[f"mid_{h}"].to_numpy()))
        C.append(chance_above(ev[f"q10_{h}"].to_numpy(), ev[f"mid_{h}"].to_numpy(), ev[f"q90_{h}"].to_numpy(), be))
        R.append(net(ev[f"y_{h}"].to_numpy()))
    G, C, R = np.array(G), np.array(C), np.array(R)
    k = G.argmax(axis=0)
    i = np.arange(len(P))
    store = (G[k, i] >= MIN_GAIN_SHARE * P) & (C[k, i] >= MIN_CHANCE)
    got = np.where(store, R[k, i], 0.0)
    return {"events": int(len(P)), "seasons": int(ev["week"].dt.year.nunique()),
            "from": int(ev["week"].dt.year.min()), "to": int(ev["week"].dt.year.max()),
            "stored_pct": float(100 * store.mean()), "lost_pct": float(100 * (got < 0).mean()),
            "gain_rs_q": float(got.mean()), "gain_pct": float(100 * np.mean(got / P)),
            "worst5_rs_q": float(np.quantile(got, 0.05))}


# ------------------------------------------------------------------ export of the trees
def export_model(m):
    """Trees of a fitted HistGradientBoostingRegressor, in the column order the model uses internally."""
    pre = m._preprocessor
    cat_cols = [i for i, c in enumerate(m.is_categorical_) if c]
    num_cols = [i for i, c in enumerate(m.is_categorical_) if not c]
    order = cat_cols + num_cols                     # internal column j = original column order[j]
    enc = pre.named_transformers_["encoder"]
    cats = [list(map(float, c)) for c in enc.categories_]
    trees = []
    for (p,) in m._predictors:
        n = p.nodes
        nodes = [[int(r["feature_idx"]), float(r["num_threshold"]), int(r["left"]), int(r["right"]),
                  float(r["value"]), int(r["is_leaf"]) | (int(r["missing_go_to_left"]) << 1) | (int(r["is_categorical"]) << 2),
                  int(r["bitset_idx"])] for r in n]
        trees.append({"n": nodes, "b": [[int(x) for x in row] for row in p.raw_left_cat_bitsets]})
    return {"base": float(np.ravel(m._baseline_prediction)[0]), "order": order, "cats": cats, "trees": trees}


def eval_export(e, X):
    """Independent tree walk on the exported numbers (the TypeScript version does exactly this)."""
    out = np.full(len(X), e["base"])
    Xi = np.asarray(X, float)[:, e["order"]]
    # categorical columns are first: raw value -> ordinal code (position in categories), unknown -> NaN
    for j, cats in enumerate(e["cats"]):
        lookup = {c: k for k, c in enumerate(cats)}
        Xi[:, j] = [lookup.get(v, np.nan) for v in Xi[:, j]]
    for t in e["trees"]:
        nodes, bits = t["n"], t["b"]
        for i, x in enumerate(Xi):
            k = 0
            while True:
                f, thr, left, right, val, flags, bidx = nodes[k]
                if flags & 1:
                    out[i] += val
                    break
                v = x[f]
                if np.isnan(v):
                    k = left if flags & 2 else right
                elif flags & 4:
                    c = int(v)
                    k = left if (bits[bidx][c >> 5] >> (c & 31)) & 1 else right
                else:
                    k = left if v <= thr else right
    return out


def farmer_forecast(fm, district, when, price):
    """Reference implementation (identical to dashboard/app.py); the app's TypeScript is tested against it."""
    when = pd.Timestamp(when)
    s = fm["d"][district].dropna()
    past = s[s.index <= when]
    if len(past):
        ref = past.iloc[-52:].median()
        gap = max((when - past.index[-1]).days, 0) / 365.25
    else:
        ref = s.iloc[:52].median()
        gap = (when - s.index[0]).days / 365.25
    ref *= np.exp(fm["growth"] * gap)
    woy = min(int(when.isocalendar()[1]), 52)
    seas = fm["season"].get((district, woy), 0.0)
    normal = ref * np.exp(0.0 if pd.isna(seas) else seas)
    x = pd.DataFrame([{"dev": np.log(price / ref), "sin": np.sin(2 * np.pi * woy / 52),
                       "cos": np.cos(2 * np.pi * woy / 52), "dcode": fm["codes"].index(district)}])
    fc = {}
    for h in H:
        q = {k: float(m.predict(x)[0]) for k, m in fm["models"][h].items()}
        q10, q50, q90 = np.sort([q[0.1], q[0.5], q[0.9]])
        fc[h] = dict(mid=q50, q10=q10 - fm["adj"][h], q50=q50, q90=q90 + fm["adj"][h])
    return fc, normal, max(gap, 0.0)


def r6(x):
    """Full precision float for JSON (None for missing): the app must reproduce the Python numbers exactly."""
    return None if x is None or not np.isfinite(float(x)) else float(x)


# ------------------------------------------------------------------ tiers for crops beyond the 25
MIN_ACTIVE_WEEKS, ACTIVE_WINDOW = 6, 16     # a district is shown when it had live prices in 6 of the last 16 weeks
PRICES_WINDOW = 8                           # a prices-only crop is listed when it was sold in the last 8 weeks


def beats_no_change(check, margin=1.05):
    """False when the model's error on unseen years is more than 5% worse than simply 'the price stays the same'
    (see data/model_comparison.csv). Such crops keep their advice but are marked 'less sure' (tier caution)."""
    ok = [c for c in check.values() if c.get("mae") is not None and c.get("mae_nochange") is not None and c["n"] >= 30]
    if not ok:
        return True
    return float(np.mean([c["mae"] for c in ok])) <= margin * float(np.mean([c["mae_nochange"] for c in ok]))


def passes_test(check):
    """The model must beat the 'same change as usual at this time of year' guess on years it never saw."""
    ok = [c for c in check.values() if c["mae"] is not None and c["mae_seasonal"] is not None and c["n"] >= 30]
    if len(ok) < len(H):
        return False
    return float(np.mean([c["mae"] for c in ok])) < float(np.mean([c["mae_seasonal"] for c in ok]))


def active_districts(lw, codes, now):
    if not len(lw):
        return []
    recent = lw[lw["week"] > now - pd.Timedelta(weeks=ACTIVE_WINDOW)]
    n = recent.groupby("old_district")["week"].nunique()
    return [c for c in codes if n.get(c, 0) >= MIN_ACTIVE_WEEKS]


def trim_after_long_gap(values):
    """Keep only the prices after the last gap of a year or more (so 'normal price' is today's level, not 2017's)."""
    v = list(values)
    run, cut = 0, 0
    for i, x in enumerate(v):
        if x is None:
            run += 1
        else:
            if run >= 52:
                cut = i
            run = 0
    return [None] * cut + v[cut:]


def live_only_doc(crop, lw, now):
    """Prices-only crop: weekly mandi prices from the live feed, no model."""
    ref = lw["price"].median()
    lw = lw[(lw["price"] >= 0.3 * ref) & (lw["price"] <= 3.5 * ref)]
    recent = lw[lw["week"] > now - pd.Timedelta(weeks=PRICES_WINDOW)]
    codes = sorted(recent["old_district"].unique().tolist())
    if not codes:
        return None
    d = lw.groupby(["week", "old_district"])["price"].median().unstack()
    d = d.reindex(pd.date_range(d.index.min(), d.index.max(), freq="W-MON"))
    codes = sorted(codes, key=lambda c: -int(d[c].notna().sum()))
    return {
        "crop": crop, "te": TELUGU[crop], "group": CROP_GROUP[crop], "perishable": crop in PERISHABLE,
        "tier": "prices", "icon": ICON[crop], "storage_type": None, "harvest_months": [], "cut": "", "codes": codes,
        "active": codes, "growth": 0.0, "adj": {}, "check": {}, "series_start": str(d.index.min().date()),
        "series": {c: [None if pd.isna(x) else float(x) for x in d[c].to_numpy()] for c in codes}, "season": {},
        "calendar": {"state": [None] * 12, "district": {}}, "backtest": [], "models": {},
        "data_through": str(lw["week"].max().date()), "live_weeks": int(lw["week"].nunique()),
    }


_ARCHIVE = None


def archive_rows(crop):
    """Agmarknet 2001-Apr 2026 records of a crop (data/andhra_all_years_raw.parquet), district -> the app's 13."""
    global _ARCHIVE
    if _ARCHIVE is None:
        from produce import COMMODITY_TO_CROP, key as ckey
        r = pd.read_parquet(DATA / "andhra_all_years_raw.parquet", columns=["District", "Market", "Commodity", "Variety", "Arrival_Date", "Modal_Price"])
        r["crop"] = r["Commodity"].map(lambda c: COMMODITY_TO_CROP.get(ckey(c)))
        r = r[r["crop"].notna() & (r["Modal_Price"] > 0)].copy()
        r["old_district"] = r["Market"].map(lambda m: master_old().get(norm(m)))
        miss = r["old_district"].isna()
        r.loc[miss, "old_district"] = r.loc[miss, "District"].map(lambda d: NEW_TO_OLD.get(re.sub(r"[^a-z]", "", str(d).lower())))
        r["date"] = pd.to_datetime(r["Arrival_Date"])
        _ARCHIVE = r
    return _ARCHIVE[_ARCHIVE["crop"] == crop]


def catalogue_doc(crop, lw, now):
    """A crop with no mandi report in the last few weeks stays in the app: its last reported price per district (archive
    2001-2026 and the live feed), clearly dated. No model, no made-up price."""
    a = archive_rows(crop)
    rows = []
    if len(a):
        rows.append(a[["old_district", "Market", "Variety", "date", "Modal_Price"]].rename(columns={"Market": "market", "Variety": "variety", "Modal_Price": "price"}))
    if lw is not None and len(lw) and {"old_district", "week", "price"} <= set(lw.columns):
        rows.append(lw.assign(date=lw["week"], market=lw.get("market", ""), variety="")[["old_district", "market", "variety", "date", "price"]])
    allr = pd.concat(rows) if rows else pd.DataFrame(columns=["old_district", "market", "variety", "date", "price"])
    allr = allr[allr["old_district"].notna()]
    last = {}
    for dist, g in allr.sort_values("date").groupby("old_district"):
        x = g.iloc[-1]
        last[dist] = {"date": str(pd.Timestamp(x["date"]).date()), "price": float(x["price"]), "market": str(x["market"]), "variety": str(x["variety"] or "")}
    codes = sorted(last, key=lambda c: last[c]["date"], reverse=True)
    series, start = {}, None
    if len(allr):
        allr = allr.assign(week=pd.to_datetime(allr["date"]).dt.to_period("W").dt.start_time)
        recent = allr[allr["week"] > allr["week"].max() - pd.Timedelta(weeks=260)]
        d = recent.groupby(["week", "old_district"])["price"].median().unstack()
        d = d.reindex(pd.date_range(d.index.min(), d.index.max(), freq="W-MON"))
        start = str(d.index.min().date())
        series = {c: [None if pd.isna(v) else float(v) for v in d[c].to_numpy()] for c in d.columns}
    # every district offered has a series (empty where its last report is older than the 5 years drawn)
    n_weeks = len(next(iter(series.values()))) if series else 0
    for c in codes:
        series.setdefault(c, [None] * n_weeks)
    through = max((v["date"] for v in last.values()), default=None)
    return {
        "crop": crop, "te": TELUGU[crop], "group": CROP_GROUP[crop], "perishable": crop in PERISHABLE,
        "tier": "prices", "icon": ICON[crop], "storage_type": None, "harvest_months": [], "cut": "", "codes": sorted(series),
        "active": codes, "growth": 0.0, "adj": {}, "check": {}, "series_start": start, "series": series, "season": {},
        "calendar": {"state": [None] * 12, "district": {}}, "backtest": [], "models": {},
        "data_through": through, "live_weeks": int(lw["week"].nunique()) if lw is not None and len(lw) else 0,
        "no_recent": True, "last_seen": last,
    }


_POOLED = None


def pooled_outlook(out, crop):
    """The shared (pooled) model's outlook for a crop, from pipeline/pooled.py: every geography with a recent price
    (Andhra district, Andhra, other states, all-India) and, per horizon, whether it passed the accuracy test on
    that crop and level ('ok'). None when pooled.py did not run."""
    global _POOLED
    if _POOLED is None:
        d = Path(out) / "pooled"
        try:
            pred = json.loads((d / "predictions.json").read_text())
            sc = pd.read_csv(d / "scores.csv")
            reg = json.loads((d / "registry.json").read_text())
            _POOLED = (pred, sc, reg)
        except (OSError, ValueError):
            _POOLED = (None, None, None)
    pred, sc, reg = _POOLED
    if pred is None or crop not in pred["forecasts"]:
        return None
    geos = [{"geo": g, **v} for g, v in pred["forecasts"][crop].items()]
    scores = sc[(sc["crop"] == crop) & (sc["geo"].fillna("") == "")][["level", "h", "n", "weeks", "mae", "mae_nochange", "wape", "wape_nochange", "bias", "direction",
                                     "coverage80", "eligible"]].round(4)
    return {"version": pred["version"], "made": pred["made"], "rule": reg["rule"], "geos": geos,
            "scores": json.loads(scores.to_json(orient="records"))}


def storage_doc(kind, crop):
    if kind is None:
        return None
    return {o: {"loss": v[0], "rent": v[1], "rate": v[2], "weather": v[3], "loss_src": v[4], "rent_src": v[5],
                "growth": {str(k): g for k, g in v[6].items()}}
            for o, v in SS.options_for(kind, crop).items()}


def fetch_rents():
    """Storage rents told by farmers and approved by an admin: median per district, storage kind and option (>= 3 reports)."""
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_ANON_KEY", "")
    if not url or not key:
        return {}
    import urllib.request
    try:
        req = urllib.request.Request(f"{url}/rest/v1/rpc/storage_rents_local", data=b"{}",
                                     headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        rows = json.load(urllib.request.urlopen(req, timeout=60))
    except Exception as e:  # noqa: BLE001
        print("Local storage rents unavailable:", str(e)[:120])
        return {}
    out = {}
    for r in rows:
        if r["n"] >= 3:
            out.setdefault(r["district"], {}).setdefault(r["kind"], {})[r["option"]] = {"rent": round(float(r["rent"]), 1), "n": r["n"]}
    return out


def weather_now():
    """Daily weather per district and storage-loss multipliers (weather.py). Never fails."""
    test = os.environ.get("WEATHER_FORECAST_FILE")
    if test:                                        # local testing without internet access to Open-Meteo
        return WX.build(json.loads(WX.NORMALS.read_text()), json.loads(Path(test).read_text()))
    return WX.today_weather()


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "web" / "public" / "data"))
    ap.add_argument("--crops", default="")
    ap.add_argument("--fixtures", default="", help="write reference forecasts for the TypeScript tests here")
    args = ap.parse_args()
    out = Path(args.out)
    (out / "crops").mkdir(parents=True, exist_ok=True)
    for old in (out / "crops").glob("*.json"):          # a crop no longer sold must not linger
        old.unlink()

    panel = pd.read_parquet(DATA / "weekly_panel.parquet")
    mm = pd.read_parquet(DATA / "market_month.parquet")
    cuts = pd.read_csv(DATA / "split_info.csv", parse_dates=["cut_week"]).set_index("commodity")["cut_week"]
    stor = pd.read_csv(DATA / "storage_settings.csv").set_index("commodity")
    sims = pd.read_csv(DATA / "simulation_summary.csv")
    extra = pd.read_csv(DATA / "extra_crops.csv", parse_dates=["cut_week"]).set_index("commodity")
    panel = pd.concat([panel, pd.read_parquet(DATA / "extra_weekly_panel.parquet")], ignore_index=True)
    mm = pd.concat([mm, pd.read_parquet(DATA / "extra_market_month.parquet")], ignore_index=True)
    cuts = pd.concat([cuts, extra["cut_week"]])
    stor = pd.concat([stor, extra[["storage_type", "harvest_months"]].dropna(subset=["storage_type"])])
    market_district = {norm(m): d for m, d in panel.groupby("market")["district"].first().items()}

    live = fetch_live(str(pd.read_parquet(DATA / "weekly_panel.parquet", columns=["week"])["week"].max().date()))
    if len(live):
        live["market_key"] = live["market"].map(norm)
        live["old_district"] = live["market_key"].map(master_old())
        miss = live["old_district"].isna()
        live.loc[miss, "old_district"] = live.loc[miss, "market_key"].map(market_district)
        miss = live["old_district"].isna()
        live.loc[miss, "old_district"] = live.loc[miss, "district"].map(lambda d: NEW_TO_OLD.get(norm(d)))
        live = live.dropna(subset=["old_district"])
    reports = fetch_reports(str(pd.read_parquet(DATA / "weekly_panel.parquet", columns=["week"])["week"].max().date()))
    if len(reports):
        live = pd.concat([live, reports], ignore_index=True) if len(live) else reports
        print(f"Approved farmer price reports used: {len(reports):,} market-weeks")
    print(f"Live weekly rows used: {len(live):,}")
    now = live["week"].max() if len(live) else pd.Timestamp.now().normalize()

    model_crops = CROPS + [c for c in extra.index if c in PRODUCE]
    other_crops = [c for c in PRODUCE if c not in model_crops]
    wanted = set(args.crops.split(",")) if args.crops else None
    index = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "horizons": H,
             "storage_sets": STORAGE_SETS, "district_te": DISTRICT_TE, "new_to_old": NEW_TO_OLD,
             "market_district": market_district,
             "markets_by_district": {d: sorted(g["market"].unique().tolist()) for d, g in panel.groupby("district")},
             "msp": MSPS.as_json(), "weather": weather_now(), "local_rents": fetch_rents(), "crops": []}
    worst = 0.0
    fixtures = []
    demoted = []

    def add(doc):
        ol = pooled_outlook(out, doc["crop"])
        if ol:
            doc["outlook"] = ol
        (out / "crops" / f"{slug(doc['crop'])}.json").write_text(json.dumps(doc, separators=(",", ":"), allow_nan=False))
        index["crops"].append({"name": doc["crop"], "slug": slug(doc["crop"]), "te": doc["te"], "group": doc["group"],
                               "perishable": doc["perishable"], "storage_type": doc["storage_type"], "tier": doc["tier"],
                               "icon": doc["icon"], "districts": doc["active"], "data_through": doc["data_through"],
                               "live_weeks": doc["live_weeks"], **({"no_recent": True} if doc.get("no_recent") else {}),
                               # horizons (days) with a tested outlook somewhere (any geography level)
                               "outlook_h": sorted({int(k) for g in (ol or {}).get("geos", []) for k, v in g["fc"].items() if v["ok"]})})
        return (out / "crops" / f"{slug(doc['crop'])}.json").stat().st_size

    for crop in model_crops:
        if wanted and crop not in wanted:
            continue
        t0 = time.time()
        original = crop in CROPS
        lw = pd.DataFrame()
        if len(live):
            lw = live[live["crop"] == crop]
            p = panel[(panel["commodity"] == crop) & panel["price"].notna()]
            ref = p.loc[p["week"] > p["week"].max() - pd.Timedelta(weeks=104), "price"].median()
            if pd.notna(ref):
                lw = lw[(lw["price"] >= 0.3 * ref) & (lw["price"] <= 3.5 * ref)]
        fm = train(panel, crop, cuts[crop], lw)
        d = fm["d"]
        live_weeks = int(len(lw["week"].unique())) if len(lw) else 0
        if original:
            # offer only districts whose last price is under 2 years old (an old price is no base for advice today)
            last = {c: d[c].last_valid_index() for c in fm["codes"]}
            active = [c for c in fm["codes"] if last[c] is not None and last[c] > now - pd.Timedelta(weeks=104)]
            tier, active = "full", active or [max(fm["codes"], key=lambda c: last[c] or pd.Timestamp(0))]
        else:
            active = active_districts(lw, fm["codes"], now)
            if not (passes_test(fm["check"]) and active):
                why = "model did not beat the seasonal guess" if active else "no district with recent prices"
                demoted.append(f"{crop} ({why})")
                other_crops.append(crop)
                continue
            e = extra.loc[crop]
            recent_weeks = int(e["weeks_since_2018"]) + live_weeks
            tier = "full" if (e["years"] >= 12 and e["weeks"] >= 500 and recent_weeks >= 150) else "caution"
        if not beats_no_change(fm["check"]):
            tier = "caution"

        # export + exactness check against scikit-learn on the training rows
        models = {}
        sample_df = fm["f"].sample(min(400, len(fm["f"])), random_state=0)[FARMER_X]
        sample = sample_df.to_numpy()
        for h in H:
            models[str(h)] = {}
            for q in QS:
                e = export_model(fm["models"][h][q])
                diff = float(np.max(np.abs(eval_export(e, sample) - fm["models"][h][q].predict(sample_df))))
                worst = max(worst, diff)
                if diff > 1e-9:
                    raise SystemExit(f"Export mismatch for {crop} {h}w q{q}: {diff}")
                models[str(h)][str(q)] = e

        start = d.index.min()
        series = {dist: [None if pd.isna(v) else float(v) for v in d[dist].to_numpy()] for dist in d.columns}
        if not original:
            series = {dist: trim_after_long_gap(v) for dist, v in series.items()}
        season = {dist: [r6(fm["season"].get((dist, w), np.nan)) for w in range(1, 53)] for dist in d.columns}
        s = mm[(mm["commodity"] == crop) & mm["full_year"] & (mm["year"] <= 2025)]
        cal_state = (s.groupby("month")["seasonal_rel"].median().reindex(range(1, 13)) * 100).round(1)
        cal_dist = {dist: [r6(v) for v in (s[s["district"] == dist].groupby("month")["seasonal_rel"].median()
                                           .reindex(range(1, 13)).fillna(s.groupby("month")["seasonal_rel"].median()) * 100)]
                    for dist in d.columns}
        kind = stor.loc[crop, "storage_type"] if crop in stor.index else None
        harvest = [int(m) for m in str(stor.loc[crop, "harvest_months"]).split()] if crop in stor.index else []
        bt = sims[sims["crop"] == crop].drop(columns=["crop"]).round(2)
        safe = None
        if kind is not None and harvest:
            main = stor.loc[crop, "main_scenario"] if "main_scenario" in stor.columns and pd.notna(stor.loc[crop, "main_scenario"]) else None
            opts = SS.options_for(kind, crop)
            main = main if main in opts else next(iter(opts))
            safe = backtest_safe(fm, harvest, opts[main])
            if safe:
                safe["storage"] = main
        doc = {
            "crop": crop, "te": TELUGU[crop], "group": CROP_GROUP[crop], "perishable": crop in PERISHABLE,
            "tier": tier, "icon": ICON[crop], "active": active,
            "storage_type": kind, "harvest_months": harvest, "cut": str(cuts[crop].date()),
            "codes": fm["codes"], "growth": r6(fm["growth"]), "adj": {str(h): r6(fm["adj"][h]) for h in H},
            "check": {str(h): fm["check"][h] for h in H},
            "series_start": str(start.date()), "series": series, "season": season,
            "calendar": {"state": [None if pd.isna(v) else float(v) for v in cal_state], "district": cal_dist},
            "backtest": bt.to_dict(orient="records"), "safe_backtest": safe, "models": models,
            # research-based storage options for this crop: loss %/month (average weather), rent, interest, weather kind, sources
            "storage": storage_doc(kind, crop),
            # storage advice only where following it did not lose money on average in years the model never saw
            "store_ok": bool(safe is None or safe["gain_rs_q"] >= 0),
            "data_through": str(pd.DataFrame(series, index=d.index).dropna(how="all").index.max().date()),
            "live_weeks": live_weeks,
            # 1/2/4-week forecasts: only horizons that beat "no change" on unseen weeks, with SHAP factors
            "short": ST.short_doc(d, cuts[crop], now),
        }
        if crop in FIXTURE_CROPS:                      # reference forecasts for the app's unit tests
            rng = np.random.default_rng(len(crop))
            for _ in range(40):
                dist = fm["codes"][rng.integers(len(fm["codes"]))]
                when = pd.Timestamp("2004-01-05") + pd.Timedelta(days=int(rng.integers(0, 8800)))
                ser = d[dist].dropna()
                price = float(np.exp(np.log(ser.median()) + rng.normal(0, 0.35)))
                fc, normal, gap = farmer_forecast(fm, dist, when, price)
                fixtures.append({"crop": slug(crop), "district": dist, "date": str(when.date()), "price": price,
                                 "normal": normal, "gap": gap, "fc": {str(h): fc[h] for h in H}})
        if not original and crop == "Cashew":          # one extra crop in the unit tests, with a trimmed series
            rng = np.random.default_rng(7)
            for _ in range(20):
                dist = active[rng.integers(len(active))]
                when = now - pd.Timedelta(days=int(rng.integers(0, 60)))
                price = float(np.exp(np.log(lw["price"].median()) + rng.normal(0, 0.2)))
                fm_trim = dict(fm, d=pd.DataFrame({k: pd.Series(v, index=d.index, dtype=float) for k, v in series.items()}))
                fc, normal, gap = farmer_forecast(fm_trim, dist, when, price)
                fixtures.append({"crop": slug(crop), "district": dist, "date": str(when.date()), "price": price,
                                 "normal": normal, "gap": gap, "fc": {str(h): fc[h] for h in H}})
        size = add(doc)
        c12 = fm["check"][12]
        print(f"{crop:17s} {tier:7s} {time.time() - t0:5.1f}s  {size / 1e3:6.0f} kB  through {doc['data_through']}  "
              f"live weeks {live_weeks:2d}  12w MAE {c12['mae']:.3f} vs season {c12['mae_seasonal']:.3f}  "
              f"districts {len(active)}/{len(fm['codes'])}", flush=True)

    for crop in other_crops:
        if wanted and crop not in wanted:
            continue
        lw = live[live["crop"] == crop] if len(live) else pd.DataFrame()
        doc = live_only_doc(crop, lw, now) if len(lw) else None
        if doc is None:
            # never drop a crop from the app: show its last reported prices, dated (catalogue, price and forecast are separate)
            doc = catalogue_doc(crop, lw, now)
        size = add(doc)
        print(f"{crop:17s} prices  {size / 1e3:6.0f} kB  live weeks {doc['live_weeks']:2d}  districts {len(doc['codes'])}")
    if demoted:
        print("Prices only, no advice:", "; ".join(demoted))

    order = {"full": 0, "caution": 1, "prices": 2}
    index["crops"].sort(key=lambda c: (order[c["tier"]], model_crops.index(c["name"]) if c["name"] in model_crops else 999, c["name"]))
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")))
    if fixtures and args.fixtures:
        Path(args.fixtures).parent.mkdir(parents=True, exist_ok=True)
        Path(args.fixtures).write_text(json.dumps(fixtures, indent=0))
        print(f"Wrote {len(fixtures)} reference forecasts to {args.fixtures}")
    tiers = pd.Series([c["tier"] for c in index["crops"]]).value_counts().to_dict()
    print(f"Crops in the app: {len(index['crops'])} {tiers}")
    print(f"Export exact: largest difference from scikit-learn = {worst:.2e}")


if __name__ == "__main__":
    main()
