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
from apconfig import CROPS, CROP_GROUP, PERISHABLE  # noqa: E402

H = [4, 8, 12]
QS = [0.1, 0.5, 0.9]
FARMER_X = ["dev", "sin", "cos", "dcode"]
FIXTURE_CROPS = ["Onion", "Paddy", "Tomato", "Dry Chillies"]

TELUGU = {"Paddy": "వరి", "Rice": "బియ్యం", "Maize": "మొక్కజొన్న", "Jowar": "జొన్న", "Bengal Gram": "శనగలు",
          "Black Gram": "మినుములు", "Red Gram": "కందులు", "Groundnut": "వేరుశనగ", "Sunflower": "పొద్దుతిరుగుడు",
          "Castor Seed": "ఆముదం గింజలు", "Cotton": "పత్తి", "Turmeric": "పసుపు", "Dry Chillies": "ఎండు మిర్చి",
          "Ajwain": "వాము", "Jaggery": "బెల్లం", "Onion": "ఉల్లిపాయ", "Potato": "బంగాళాదుంప", "Tomato": "టమాటా",
          "Brinjal": "వంకాయ", "Green Chilli": "పచ్చి మిర్చి", "Cabbage": "క్యాబేజీ", "Ridge Gourd": "బీరకాయ",
          "Cluster Beans": "గోరుచిక్కుడు", "Lemon": "నిమ్మకాయ", "Lime": "నిమ్మ (లైమ్)"}
DISTRICT_TE = {"Anantapur": "అనంతపురం", "Chittor": "చిత్తూరు", "Cuddapah": "కడప", "East Godavari": "తూర్పు గోదావరి",
               "Guntur": "గుంటూరు", "Krishna": "కృష్ణా", "Kurnool": "కర్నూలు", "Nellore": "నెల్లూరు",
               "Prakasam": "ప్రకాశం", "Srikakulam": "శ్రీకాకుళం", "Vijayanagaram": "విజయనగరం",
               "Visakhapatnam": "విశాఖపట్నం", "West Godavari": "పశ్చిమ గోదావరి"}
# storage presets: loss % per month, rent Rs/q/month, interest % per year (same as Notebook 6)
STORAGE_SETS = {
    "Durable": {"Home storage in bags": [1.5, 0.0, 7.0], "Warehouse": [0.5, 10.0, 7.0], "Poor home storage": [3.0, 0.0, 7.0]},
    "Dry chillies": {"Cold storage": [0.5, 60.0, 7.0], "Farm storage": [3.0, 0.0, 7.0]},
    "Onion": {"Farm ventilated storage": [10.0, 5.0, 7.0], "Well-managed storage": [5.0, 15.0, 7.0], "Cold storage": [1.25, 50.0, 7.0]},
    "Potato": {"Cold storage": [1.0, 30.0, 7.0], "Farm heap": [6.0, 0.0, 7.0]},
}
NEW_TO_OLD = {
    "srikakulam": "Srikakulam", "parvathipurammanyam": "Vijayanagaram", "vizianagaram": "Vijayanagaram",
    "vijayanagaram": "Vijayanagaram", "allurisitharamaraju": "Visakhapatnam", "visakhapatnam": "Visakhapatnam",
    "anakapalli": "Visakhapatnam", "anakapally": "Visakhapatnam", "kakinada": "East Godavari",
    "eastgodavari": "East Godavari", "drbraambedkarkonaseema": "East Godavari", "drbrambedkarkonaseema": "East Godavari", "drbrakonaseema": "East Godavari",
    "konaseema": "East Godavari", "polavaram": "West Godavari", "eluru": "West Godavari", "westgodavari": "West Godavari",
    "ntr": "Krishna", "krishna": "Krishna", "palnadu": "Guntur", "guntur": "Guntur", "bapatla": "Guntur",
    "prakasam": "Prakasam", "markapuram": "Prakasam", "spsnellore": "Nellore", "sripottisriramulunellore": "Nellore",
    "nellore": "Nellore", "kurnool": "Kurnool", "nandyal": "Kurnool", "ananthapuramu": "Anantapur",
    "anantapuramu": "Anantapur", "anantapur": "Anantapur", "srisathyasai": "Anantapur", "ysrkadapa": "Cuddapah",
    "kadapa": "Cuddapah", "cuddapah": "Cuddapah", "annamayya": "Cuddapah", "tirupathi": "Chittor",
    "tirupati": "Chittor", "chittor": "Chittor", "chittoor": "Chittor", "madanapalle": "Chittor",
}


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

    models, adj, check = {}, {}, {}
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
                        coverage=float(np.mean((y >= lo - adj[h]) & (y <= hi + adj[h]))) if len(y) else None)
        models[h] = {q: fit(rows, h, q) for q in QS}
    yearly = np.log(d.median(axis=1)).groupby(d.index.year).median().dropna()
    growth = float(np.polyfit(yearly.index, yearly.values, 1)[0]) if len(yearly) >= 3 else 0.0
    season = f.groupby(["district", "woy"])["dev"].median()
    return dict(models=models, adj=adj, d=d, growth=growth, season=season, codes=list(d.columns), check=check, f=f)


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


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "web" / "public" / "data"))
    ap.add_argument("--crops", default="")
    ap.add_argument("--fixtures", default="", help="write reference forecasts for the TypeScript tests here")
    args = ap.parse_args()
    out = Path(args.out)
    (out / "crops").mkdir(parents=True, exist_ok=True)

    panel = pd.read_parquet(DATA / "weekly_panel.parquet")
    mm = pd.read_parquet(DATA / "market_month.parquet")
    cuts = pd.read_csv(DATA / "split_info.csv", parse_dates=["cut_week"]).set_index("commodity")["cut_week"]
    stor = pd.read_csv(DATA / "storage_settings.csv").set_index("commodity")
    sims = pd.read_csv(DATA / "simulation_summary.csv")
    market_district = {norm(m): d for m, d in panel.groupby("market")["district"].first().items()}

    live = fetch_live(str(panel["week"].max().date()))
    if len(live):
        live["market_key"] = live["market"].map(norm)
        live["old_district"] = live["market_key"].map(market_district)
        miss = live["old_district"].isna()
        live.loc[miss, "old_district"] = live.loc[miss, "district"].map(lambda d: NEW_TO_OLD.get(norm(d)))
        live = live.dropna(subset=["old_district"])
    print(f"Live weekly rows used: {len(live):,}")

    crops = [c for c in CROPS if not args.crops or c in args.crops.split(",")]
    index = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "horizons": H,
             "storage_sets": STORAGE_SETS, "district_te": DISTRICT_TE, "new_to_old": NEW_TO_OLD,
             "market_district": market_district,
             "markets_by_district": {d: sorted(g["market"].unique().tolist()) for d, g in panel.groupby("district")},
             "crops": []}
    worst = 0.0
    fixtures = []
    for crop in crops:
        t0 = time.time()
        lw = pd.DataFrame()
        if len(live):
            lw = live[live["crop"] == crop]
            p = panel[(panel["commodity"] == crop) & panel["price"].notna()]
            ref = p.loc[p["week"] > p["week"].max() - pd.Timedelta(weeks=104), "price"].median()
            if pd.notna(ref):
                lw = lw[(lw["price"] >= 0.3 * ref) & (lw["price"] <= 3.5 * ref)]
        fm = train(panel, crop, cuts[crop], lw)
        d = fm["d"]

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
        season = {dist: [r6(fm["season"].get((dist, w), np.nan)) for w in range(1, 53)] for dist in d.columns}
        s = mm[(mm["commodity"] == crop) & mm["full_year"] & (mm["year"] <= 2025)]
        cal_state = (s.groupby("month")["seasonal_rel"].median().reindex(range(1, 13)) * 100).round(1)
        cal_dist = {dist: [r6(v) for v in (s[s["district"] == dist].groupby("month")["seasonal_rel"].median()
                                           .reindex(range(1, 13)).fillna(s.groupby("month")["seasonal_rel"].median()) * 100)]
                    for dist in d.columns}
        kind = stor.loc[crop, "storage_type"] if crop in stor.index else None
        harvest = [int(m) for m in str(stor.loc[crop, "harvest_months"]).split()] if crop in stor.index else []
        bt = sims[sims["crop"] == crop].drop(columns=["crop"]).round(2)
        doc = {
            "crop": crop, "te": TELUGU[crop], "group": CROP_GROUP[crop], "perishable": crop in PERISHABLE,
            "storage_type": kind, "harvest_months": harvest, "cut": str(cuts[crop].date()),
            "codes": fm["codes"], "growth": r6(fm["growth"]), "adj": {str(h): r6(fm["adj"][h]) for h in H},
            "check": {str(h): fm["check"][h] for h in H},
            "series_start": str(start.date()), "series": series, "season": season,
            "calendar": {"state": [None if pd.isna(v) else float(v) for v in cal_state], "district": cal_dist},
            "backtest": bt.to_dict(orient="records"), "models": models,
            "data_through": str(d.dropna(how="all").index.max().date()),
            "live_weeks": int(len(lw["week"].unique())) if len(lw) else 0,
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
        (out / "crops" / f"{slug(crop)}.json").write_text(json.dumps(doc, separators=(",", ":"), allow_nan=False))
        size = (out / "crops" / f"{slug(crop)}.json").stat().st_size
        index["crops"].append({"name": crop, "slug": slug(crop), "te": TELUGU[crop], "group": CROP_GROUP[crop],
                               "perishable": crop in PERISHABLE, "storage_type": kind, "districts": fm["codes"],
                               "data_through": doc["data_through"], "live_weeks": doc["live_weeks"]})
        print(f"{crop:14s} {time.time() - t0:5.1f}s  {size / 1e3:6.0f} kB  through {doc['data_through']}  "
              f"live weeks {doc['live_weeks']:2d}  12w MAE {fm['check'][12]['mae']:.3f} vs season {fm['check'][12]['mae_seasonal']:.3f}",
              flush=True)
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")))
    if fixtures and args.fixtures:
        Path(args.fixtures).parent.mkdir(parents=True, exist_ok=True)
        Path(args.fixtures).write_text(json.dumps(fixtures, indent=0))
        print(f"Wrote {len(fixtures)} reference forecasts to {args.fixtures}")
    print(f"Export exact: largest difference from scikit-learn = {worst:.2e}")


if __name__ == "__main__":
    main()
