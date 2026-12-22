"""One shared (pooled) price-movement model for every crop, district, state and horizon (Prompt 1, Dec 2026).

Why: a separate model per crop and district needs years of local prices; most crops in the app do not have them
(Wheat in Andhra: 4,059 daily rows, last in 2017). A single model learns how prices move from all series together
(Andhra districts, Andhra as a whole, other states, all-India) and is then checked crop by crop on years it never saw.

Data (no made-up rows):
  * Agmarknet archive for Andhra, 2001 - Apr 2026 (data/andhra_all_years_raw.parquet, daily rows)
  * the live Supabase table mandi_prices (Andhra daily rows from Aug 2024, backfill continuing)
  * public.interstate_daily: all-India Agmarknet rows, one sampled day a week, median per state (Prompt 1)
Series: (crop, geography) at levels  district (Andhra older district) | AP (Andhra median) | state (other states) |
        IN (all-India median of states). Daily where the source is daily, weekly for interstate.
Target: log(price at t+h) - log(price at t), h in HZ days; the price at t+h is the first observation in a short
        window after t+h (no observation -> no row; daily horizons only exist for daily series).
Features: only data up to t (lags, rolling medians, volatility, season, Andhra and all-India moves, crop / geography).
Split: train origins with target date < CUT_TRAIN; calibration (interval widths) up to CUT_CAL; test after CUT_CAL.
Shown only where it beats "no change" by 3% on that crop's test rows and its 80% range held 65-95% of prices.
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from produce import COMMODITY_TO_CROP, PRODUCE, key as ckey  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
HZ = [1, 3, 7, 14, 30, 60, 90]
WIN = {1: (1, 4), 3: (3, 6), 7: (7, 11), 14: (14, 19), 30: (30, 38), 60: (60, 72), 90: (90, 106)}
QS = (0.1, 0.5, 0.9)
CUT_TRAIN, CUT_CAL = pd.Timestamp("2021-07-01"), pd.Timestamp("2023-01-01")
LEVELS = {"district": 0, "AP": 1, "state": 2, "IN": 3}
FEATURES = ["ret1", "ret3", "ret7", "ret14", "ret30", "ret60", "ret90", "ret365", "rel90", "rel365", "vol30", "n30", "gap",
            "doy_s", "doy_c", "ap_ret7", "ap_ret30", "in_ret30", "vs_ap", "vs_in", "seas", "level", "crop_c", "geo_c", "group_c"]
CATS = ["crop_c", "geo_c", "group_c", "level"]
FEATURE_VERSION = 1
SHOW_GAIN, COVER = 0.97, (0.65, 0.95)          # same rule as the short-term forecasts (MODELS.md)
# Crop-specific external features (Prompt 4, pipeline/selection_p4.py): a crop x level x horizon gets an extra model
# with one external group only where that group beat prices-only on 2021-22 AND on 2023 (never chosen on the test
# years). Everywhere else the prices-only model is used. Missing routing file or external data -> prices only.
ROUTING_FILE = ROOT / "pipeline" / "routing.json"
ROUTE_GROUPS = {"C": ("weather_local", "weather_competing", "satellite"), "K": ("calendar",),
                "CK": ("weather_local", "weather_competing", "satellite", "calendar"),
                "D_noSCR": ("production_india", "production_ap"), "D_SCRcons": ("production_india", "production_ap"),
                "F": ("fx", "intl_price", "fertiliser_cost", "fuel_transport", "economy")}


def load_routes():
    try:
        return json.loads(ROUTING_FILE.read_text())["routes"]
    except Exception:  # noqa: BLE001
        return {}


def route_columns(ext_cols, cfg):
    import external_features as X
    gs = ROUTE_GROUPS[cfg]
    cols = [c for c in ext_cols if next((g for p, g in X.GROUP_OF if c.startswith(p)), "other") in gs and not c.endswith("_age")]
    if cfg == "D_noSCR":
        return [c for c in cols if not c.startswith("scr_")]
    if cfg == "D_SCRcons":            # crop reports one year later than their (estimated) publication date
        return [c for c in cols if not c.startswith("scr_") or c.endswith("__c")]
    return [c for c in cols if not c.endswith("__c")]


def add_external(df, routes):
    """Joins the external features (weekly, as of the last Monday on or before each origin) needed by the routes."""
    if not routes:
        return df, []
    try:
        import external_features as X
        url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"]
        data = X.load(url, key)
        dates = pd.date_range("2015-12-28", pd.Timestamp.today().normalize(), freq="W-MON")
        crops = sorted({k.split("|")[0] for k in routes})
        ext = X.build(crops, dates, data)
        if "D_SCRcons" in set(routes.values()):
            ext = ext.sort_values(["crop", "date"])
            sc = [c for c in ext.columns if c.startswith("scr_")]
            sh = ext.groupby("crop")[sc].shift(52); sh.columns = [c + "__c" for c in sc]
            ext = pd.concat([ext, sh], axis=1)
        cols = sorted({c for cfg in set(routes.values()) for c in route_columns([c for c in ext.columns if c not in ("crop", "date")], cfg)})
        ext = ext[["crop", "date"] + cols].rename(columns={"date": "wk"})
        for c in cols:
            ext[c] = pd.to_numeric(ext[c], errors="coerce").astype("float32")
        ext["wk"] = pd.to_datetime(ext["wk"]).astype("datetime64[ns]")
        d = df.assign(_d=pd.to_datetime(df["date"]).astype("datetime64[ns]")).sort_values("_d")
        m = pd.merge_asof(d, ext.sort_values("wk"), left_on="_d", right_on="wk", by="crop", direction="backward", tolerance=pd.Timedelta(days=6))
        return m.drop(columns=["wk", "_d"]).sort_values(["crop", "geo", "t"]).reset_index(drop=True), cols
    except Exception as e:  # noqa: BLE001
        print(f"external features unavailable, prices-only everywhere: {str(e)[:120]}")
        return df, []


# ------------------------------------------------------------------ data
def _get(url, key, path, params=""):
    rows, start = [], 0
    while True:
        for attempt in range(4):
            try:
                req = urllib.request.Request(f"{url}/rest/v1/{path}?{params}", headers={
                    "apikey": key, "Authorization": f"Bearer {key}", "Range-Unit": "items", "Range": f"{start}-{start + 999}"})
                chunk = json.load(urllib.request.urlopen(req, timeout=90))
                break
            except Exception as e:  # noqa: BLE001
                if attempt == 3:
                    print(f"{path} unavailable: {str(e)[:100]}")
                    return rows
                time.sleep(4 * (attempt + 1))
        rows += chunk
        if len(chunk) < 1000:
            return rows
        start += 1000


def load_rows():
    """Daily Andhra rows (archive + live) and weekly interstate state medians, as (crop, level, geo, date, price)."""
    import build_models as BM
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_ANON_KEY", "")
    a = pd.read_parquet(DATA / "andhra_all_years_raw.parquet", columns=["District", "Market", "Commodity", "Arrival_Date", "Modal_Price"])
    a["crop"] = a["Commodity"].map(lambda c: COMMODITY_TO_CROP.get(ckey(c)))
    a = a[a["crop"].notna() & (a["Modal_Price"] > 0)]
    mo = BM.master_old()
    a["geo"] = a["Market"].map(lambda m: mo.get(BM.norm(m)))
    miss = a["geo"].isna()
    a.loc[miss, "geo"] = a.loc[miss, "District"].map(lambda d: BM.NEW_TO_OLD.get(BM.norm(d)))
    ap = pd.DataFrame({"crop": a["crop"], "geo": a["geo"], "date": pd.to_datetime(a["Arrival_Date"]), "price": a["Modal_Price"].astype(float)})
    live = pd.DataFrame()
    if url and key:
        rows = _get(url, key, "mandi_prices", "select=arrival_date,market,district,crop,modal_price&crop=not.is.null&order=arrival_date")
        if rows:
            live = pd.DataFrame(rows)
            live["geo"] = live["market"].map(lambda m: mo.get(BM.norm(m)))
            miss = live["geo"].isna()
            live.loc[miss, "geo"] = live.loc[miss, "district"].map(lambda d: BM.NEW_TO_OLD.get(BM.norm(d)))
            live = pd.DataFrame({"crop": live["crop"], "geo": live["geo"], "date": pd.to_datetime(live["arrival_date"]),
                                 "price": live["modal_price"].astype(float)})
            live = live[live["date"] > ap["date"].max()]            # the archive covers everything before Apr 2026
    ap = pd.concat([ap, live], ignore_index=True)
    ap = ap[ap["crop"].isin(PRODUCE.keys())]
    inter = pd.DataFrame()
    if url and key:
        rows, archived = [], set()
        # years moved to the private Parquet archive (pipeline/daily_store.py) are read from there; the rest from the
        # database. INTERSTATE_SOURCE=db forces the old database-only path (used to prove both give identical inputs).
        if os.environ.get("INTERSTATE_SOURCE") != "db":
            try:
                import daily_store as DS
                if not os.environ.get("ARCHIVE_TOKEN"):
                    raise RuntimeError("ARCHIVE_TOKEN not set")
                arch, archived = DS.load_series()
                if arch:
                    rows += [dict(zip(("commodity", "state", "day", "markets", "modal_median"), r)) for r in arch]
                    print(f"interstate: {len(arch):,} daily rows for {len(archived)} archived years from private storage")
            except Exception as e:  # noqa: BLE001
                # archived years are no longer in the database: training without them would silently change the
                # model's inputs, so the build stops here and the published model of the previous day stays live
                raise RuntimeError(f"interstate archive unreadable ({str(e)[:100]}); not training on partial data") from e
        for yr in range(2001, datetime.now(timezone.utc).year + 1):       # one RPC call per year (public.interstate_series)
            if yr in archived:
                continue
            for attempt in range(4):
                try:
                    req = urllib.request.Request(f"{url}/rest/v1/rpc/interstate_series", data=json.dumps({"p_from": f"{yr}-01-01", "p_to": f"{yr + 1}-01-01"}).encode(),
                                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
                    rows += [dict(zip(("commodity", "state", "day", "markets", "modal_median"), r)) for r in json.load(urllib.request.urlopen(req, timeout=180))]
                    break
                except Exception as e:  # noqa: BLE001
                    if attempt == 3:
                        print(f"interstate {yr} unavailable: {str(e)[:100]}")
                    time.sleep(5 * (attempt + 1))
        if rows:
            inter = pd.DataFrame(rows)
            inter["crop"] = inter["commodity"].map(lambda c: COMMODITY_TO_CROP.get(ckey(c)))
            inter = inter[inter["crop"].notna()]
            inter = pd.DataFrame({"crop": inter["crop"], "state": inter["state"], "date": pd.to_datetime(inter["day"]),
                                  "price": inter["modal_median"].astype(float), "markets": inter["markets"].astype(int)})
    return ap, live, inter


def build_series(ap, inter):
    """Median price per (crop, level, geo, day); drops prices far from the series' own usual level (unit slips)."""
    parts = []
    d = ap.dropna(subset=["geo"]).groupby(["crop", "geo", "date"])["price"].median().reset_index()
    d["level"] = "district"
    parts.append(d)
    s = ap.groupby(["crop", "date"])["price"].median().reset_index()
    s["geo"], s["level"] = "AP", "AP"
    parts.append(s)
    if len(inter):
        st = inter[inter["state"] != "Andhra Pradesh"].copy()
        st["geo"], st["level"] = "ST:" + st["state"], "state"
        parts.append(st[["crop", "geo", "date", "price", "level", "markets"]])
        nat = inter.groupby(["crop", "date"]).agg(price=("price", "median"), states=("state", "nunique")).reset_index()
        nat = nat[nat["states"] >= 3]
        nat["geo"], nat["level"] = "IN", "IN"
        parts.append(nat[["crop", "geo", "date", "price", "level"]])
    x = pd.concat(parts, ignore_index=True)
    med = x.groupby(["crop", "geo"])["price"].transform("median")
    x = x[(x["price"] >= 0.25 * med) & (x["price"] <= 4 * med)]
    return x.sort_values(["crop", "geo", "date"]).reset_index(drop=True)


# ------------------------------------------------------------------ features
def _asof(t, p, q, lag, tol):
    """log price at the last observation in [q-lag-tol, q-lag] (NaN when none)."""
    want = q - lag
    i = np.searchsorted(t, want, side="right") - 1
    ok = (i >= 0)
    out = np.full(len(q), np.nan)
    ii = np.clip(i, 0, None)
    good = ok & (t[ii] >= want - tol)
    out[good] = p[ii[good]]
    return out


def series_features(g):
    """Features and targets for one series (dates sorted)."""
    t = (g["date"].values.astype("datetime64[D]").astype(np.int64))
    p = np.log(g["price"].values)
    s = pd.Series(p, index=g["date"].values)
    f = {}
    for k in (1, 3, 7, 14, 30, 60, 90, 365):
        f[f"ret{k}"] = p - _asof(t, p, t, k, max(3, k // 3))
    f["rel90"] = p - s.rolling("90D").median().values
    f["rel365"] = p - s.rolling("365D").median().values
    f["vol30"] = pd.Series(np.r_[np.nan, np.diff(p)], index=g["date"].values).rolling("30D", min_periods=3).std().values
    f["n30"] = s.rolling("30D").count().values
    f["gap"] = np.r_[np.nan, np.diff(t)].astype(float)
    # exponential smoothing level (half-life 14 days, on the series' own dates): a statistical candidate, not a model feature
    f["ewm_gap"] = p - s.ewm(halflife="14D", times=g["date"].values).mean().values
    doy = g["date"].dt.dayofyear.values
    f["doy_s"], f["doy_c"] = np.sin(2 * np.pi * doy / 365.25), np.cos(2 * np.pi * doy / 365.25)
    for h in HZ:
        lo, hi = WIN[h]
        j = np.searchsorted(t, t + lo, side="left")
        jj = np.clip(j, 0, len(t) - 1)
        ok = (j < len(t)) & (t[jj] <= t + hi)
        y = np.full(len(t), np.nan)
        y[ok] = p[jj[ok]] - p[ok]
        f[f"y{h}"] = y
        f[f"tdate{h}"] = np.where(ok, t[jj], -1)
    out = pd.DataFrame(f)
    out["t"], out["date"], out["logp"] = t, g["date"].values, p
    return out


def build_frame(series):
    frames = []
    for (crop, geo), g in series.groupby(["crop", "geo"], sort=False):
        if len(g) < 20:
            continue
        f = series_features(g.reset_index(drop=True))
        f["crop"], f["geo"], f["level"] = crop, geo, LEVELS[g["level"].iloc[0]]
        frames.append(f)
    df = pd.concat(frames, ignore_index=True)
    # Andhra-wide and all-India moves of the same crop known at t (as of the latest observation on or before t)
    for name, lev in (("ap", "AP"), ("in", "IN")):
        ref = df[df["geo"] == lev][["crop", "t", "logp", "ret7", "ret30"]].rename(
            columns={"logp": f"{name}_p", "ret7": f"{name}_ret7", "ret30": f"{name}_ret30"}).sort_values("t")
        df = df.sort_values("t")
        df = pd.merge_asof(df, ref, on="t", by="crop", direction="backward", tolerance=10)
    df["vs_ap"] = df["logp"] - df["ap_p"]
    df["vs_in"] = df["logp"] - df["in_p"]
    df["group_c"] = df["crop"].map(lambda c: PRODUCE[c][1])
    for c in ("crop", "geo"):
        df[f"{c}_c"] = df[c]
    return df.sort_values(["crop", "geo", "t"]).reset_index(drop=True)


def add_seasonal(df, h):
    """Average move at this time of year for the crop, learnt from training rows only (also the seasonal baseline)."""
    tr = df[(pd.to_datetime(df[f"tdate{h}"].where(df[f"tdate{h}"] >= 0), unit="D") < CUT_TRAIN) & df[f"y{h}"].notna()]
    woy = (pd.to_datetime(df["date"]).dt.isocalendar().week.astype(int).clip(1, 52) - 1) // 2
    tw = woy.loc[tr.index]
    tab = tr.assign(w=tw).groupby(["crop", "w"])[f"y{h}"].agg(["mean", "count"])
    allc = tr.groupby("crop")[f"y{h}"].mean()
    m = tab["mean"] * tab["count"] / (tab["count"] + 30)      # shrunk towards 0 for sparse crop-weeks
    seas = pd.Series(list(zip(df["crop"], woy))).map(m.to_dict()).astype(float).values
    seas = np.where(np.isnan(seas), df["crop"].map(allc * 0).fillna(0).values, seas)
    return seas


# ------------------------------------------------------------------ models
def cat_frame(X, cats=None):
    X = X.copy()
    for c in CATS:
        X[c] = pd.Categorical(X[c].astype(str), categories=None if cats is None else cats[c])
    return X


def fit_lgb(X, y, q, seed=0):
    import lightgbm as lgb
    m = lgb.LGBMRegressor(objective="quantile" if q != 0.5 else "l1", alpha=q, n_estimators=400, learning_rate=0.05,
                          num_leaves=63, min_child_samples=50, subsample=0.8, subsample_freq=1, colsample_bytree=0.8,
                          cat_smooth=20, max_cat_to_onehot=8, random_state=seed, verbose=-1, n_jobs=os.cpu_count())
    m.fit(X, y, categorical_feature=CATS)
    return m


def metrics(y, pred, lo, hi, logp):
    """Errors on the log change and on the price itself (WAPE). Direction: only moves bigger than 1%."""
    e = pred - y
    p_true, p_hat = np.exp(logp + y), np.exp(logp + pred)
    big = np.abs(y) > 0.01
    return {"n": int(len(y)), "mae": float(np.mean(np.abs(e))), "mae_nochange": float(np.mean(np.abs(y))),
            "rmse": float(np.sqrt(np.mean(e ** 2))), "wape": float(np.sum(np.abs(p_hat - p_true)) / np.sum(p_true)),
            "wape_nochange": float(np.sum(np.abs(np.exp(logp) - p_true)) / np.sum(p_true)), "bias": float(np.mean(e)),
            "direction": float(np.mean(np.sign(pred[big]) == np.sign(y[big]))) if big.any() else None,
            "coverage80": float(np.mean((y >= lo) & (y <= hi)))}


def eligible(m, weeks):
    return bool(m["n"] >= 30 and weeks >= 8 and m["mae"] <= SHOW_GAIN * m["mae_nochange"] and COVER[0] <= m["coverage80"] <= COVER[1])


def train_all(df, out_dir, quick=False, routes=None, ext_cols=None):
    """Fits q10/q50/q90 per horizon, calibrates the 80% range on 2021-22, scores 2023 onwards per crop and level."""
    td = {h: pd.to_datetime(df[f"tdate{h}"].where(df[f"tdate{h}"] >= 0), unit="D") for h in HZ}
    cats = {c: sorted(df[c].astype(str).unique()) for c in CATS}
    models, cal, scores, overall = {}, {}, [], {}
    routes = routes or {}
    ext_models = {}
    for h in HZ:
        t0 = time.time()
        df["seas"] = add_seasonal(df, h)
        have = df[f"y{h}"].notna()
        tr = have & (td[h] < CUT_TRAIN)
        ca = have & (df["date"] >= CUT_TRAIN) & (td[h] < CUT_CAL)
        te = have & (df["date"] >= CUT_CAL)
        if tr.sum() < 1000:
            print(f"h={h}: too few training rows ({tr.sum()})")
            continue
        Xtr = cat_frame(df.loc[tr, FEATURES], cats)
        sel = None
        if quick and tr.sum() > 300_000:              # older years thinned for speed; the newest years kept whole
            keep = df.loc[tr, "date"] >= pd.Timestamp("2016-01-01")
            rng = np.random.default_rng(h)
            sel = keep.values | (rng.random(tr.sum()) < 0.35)
            Xtr, ytr = Xtr[sel], df.loc[tr, f"y{h}"].values[sel]
        else:
            ytr = df.loc[tr, f"y{h}"].values
        ms = {q: fit_lgb(Xtr, ytr, q) for q in QS}
        # routed external models for this horizon (median only; their ranges come from calibration residuals)
        ext_h, ext_pred = {}, {}
        for cfg in sorted({v for k, v in routes.items() if k.endswith(f"|{h}")}):
            cols = route_columns(ext_cols or [], cfg)
            if not cols:
                continue
            feats = FEATURES + cols
            Xe = cat_frame(df.loc[tr, feats], cats)
            ye = df.loc[tr, f"y{h}"].values
            if quick and tr.sum() > 300_000:
                Xe, ye = Xe[sel], ye[sel]
            me = fit_lgb(Xe, ye, 0.5)
            ext_h[cfg] = {"features": cols, "model": me}
            ext_pred[cfg] = {"ca": me.predict(cat_frame(df.loc[ca, feats], cats)), "te": me.predict(cat_frame(df.loc[te, feats], cats))}
        ext_models[h] = ext_h
        Xca, Xte = cat_frame(df.loc[ca, FEATURES], cats), cat_frame(df.loc[te, FEATURES], cats)
        # conformal widening per level: the 80% range must hold on unseen calibration years
        pc = {q: ms[q].predict(Xca) for q in QS}
        yc = df.loc[ca, f"y{h}"].values
        lev_c = df.loc[ca, "level"].values
        widen = {}
        for lv in sorted(set(lev_c)):
            k = lev_c == lv
            if k.sum() < 50:
                continue
            err = np.maximum(pc[0.1][k] - yc[k], yc[k] - pc[0.9][k])
            widen[int(lv)] = float(np.quantile(err, min(1.0, 0.8 * (1 + 1 / k.sum()))))
        # a geography with enough calibration rows gets its own width (sparse states are much noisier than the level)
        geo_c = (df.loc[ca, "crop"] + "|" + df.loc[ca, "geo"]).values
        err_all = np.maximum(pc[0.1] - yc, yc - pc[0.9])
        for gk in pd.unique(geo_c):
            k = geo_c == gk
            if k.sum() >= 50:
                widen[gk] = float(np.quantile(err_all[k], min(1.0, 0.8 * (1 + 1 / k.sum()))))
        cal[h] = widen
        pt = {q: ms[q].predict(Xte) for q in QS}
        lev_t = df.loc[te, "level"].values
        geo_t = (df.loc[te, "crop"] + "|" + df.loc[te, "geo"]).values
        w = np.array([widen.get(gk, widen.get(int(lv), 0.0)) for gk, lv in zip(geo_t, lev_t)])
        lo, hi = np.minimum(pt[0.1] - w, pt[0.5]), np.maximum(pt[0.9] + w, pt[0.5])
        yt, lp = df.loc[te, f"y{h}"].values, df.loc[te, "logp"].values
        seas_t = df.loc[te, "seas"].values
        # per crop and geography: pick the method with the lowest error on the calibration years (2021-22), then judge
        # it on 2023+ only. Candidates: the shared model, seasonal pattern, 90-day median, exponential smoothing, and
        # two equal-weight ensembles. "No change" is the yardstick, never a chosen "forecast".
        def cands(idx, p50):
            sea = df.loc[idx, "seas"].values
            ma = -np.nan_to_num(df.loc[idx, "rel90"].values)
            sm = -np.nan_to_num(df.loc[idx, "ewm_gap"].values)
            return {"lightgbm": p50, "seasonal": sea, "moving_avg90": ma, "smoothing": sm,
                    "ens_lgbm_seasonal": (p50 + sea) / 2, "ens_lgbm_smoothing": (p50 + sm) / 2}
        cc, ct = cands(ca, pc[0.5]), cands(te, pt[0.5])
        for cfg, pr_ in ext_pred.items():       # routed cells only; elsewhere identical to the shared model (never chosen)
            for part, idx, base_, dst in (("ca", ca, pc[0.5], cc), ("te", te, pt[0.5], ct)):
                key_ = (df.loc[idx, "crop"] + "|" + df.loc[idx, "level"].astype(str) + f"|{h}").values
                on = np.array([routes.get(k) == cfg for k in key_])
                dst[f"lgbm_{cfg}"] = np.where(on, pr_[part], base_)
        gk_c = (df.loc[ca, "crop"] + "|" + df.loc[ca, "geo"]).values
        lk_c = (df.loc[ca, "crop"] + "|L" + df.loc[ca, "level"].astype(str)).values
        choice, resid, base = {}, {}, {}
        for keys in (lk_c, gk_c):                      # geography choice overrides the level choice when it has rows
            for k in pd.unique(keys):
                m = keys == k
                if m.sum() < 30:
                    continue
                best = min(cc, key=lambda nm: np.mean(np.abs(cc[nm][m] - yc[m])))
                choice[k] = best
                r = yc[m] - cc[best][m]
                resid[k] = (float(np.quantile(r, 0.1)), float(np.quantile(r, 0.9)))
                base[k] = (float(np.quantile(yc[m], 0.1)), float(np.quantile(yc[m], 0.9)))
        gk_t = (df.loc[te, "crop"] + "|" + df.loc[te, "geo"]).values
        lk_t = (df.loc[te, "crop"] + "|L" + df.loc[te, "level"].astype(str)).values
        meth = np.array([choice.get(g, choice.get(l, "lightgbm")) for g, l in zip(gk_t, lk_t)])
        yhat = np.zeros(len(yt))
        for nm, v in ct.items():
            yhat[meth == nm] = v[meth == nm]
        rq = [resid.get(g, resid.get(l)) for g, l in zip(gk_t, lk_t)]
        slo = np.array([yhat[i] + (q[0] if q else -0.1) for i, q in enumerate(rq)])
        shi = np.array([yhat[i] + (q[1] if q else 0.1) for i, q in enumerate(rq)])
        use_ml = meth == "lightgbm"
        lo_s, hi_s = np.where(use_ml, lo, np.minimum(slo, yhat)), np.where(use_ml, hi, np.maximum(shi, yhat))
        bq = [base.get(g, base.get(l)) for g, l in zip(gk_t, lk_t)]
        blo = np.array([q[0] if q else np.nan for q in bq]); bhi = np.array([q[1] if q else np.nan for q in bq])
        overall[h] = {**metrics(yt, pt[0.5], lo, hi, lp), "mae_seasonal": float(np.mean(np.abs(seas_t - yt))),
                      "mae_selected": float(np.mean(np.abs(yhat - yt))),
                      "methods_chosen": {k: int(v) for k, v in zip(*np.unique(meth, return_counts=True))},
                      "train_rows": int(len(ytr)), "cal_rows": int(ca.sum())}
        tdf = df.loc[te, ["crop", "geo", "level", "date"]].assign(y=yt, p=yhat, lo=lo_s, hi=hi_s, lp=lp, s=seas_t, meth=meth, blo=blo, bhi=bhi, pl=pt[0.5])
        # scored per crop and level (reporting) and per crop and geography (what the app may show: each shown
        # geography must itself have passed on its own test rows)
        for keys, grp in (("level", ["crop", "level"]), ("geo", ["crop", "level", "geo"])):
            for kv, g in tdf.groupby(grp):
                m = metrics(g["y"].values, g["p"].values, g["lo"].values, g["hi"].values, g["lp"].values)
                m["mae_seasonal"] = float(np.mean(np.abs(g["s"].values - g["y"].values)))
                weeks = int(pd.to_datetime(g["date"]).dt.to_period("W").nunique())
                mm = g["meth"].mode().iloc[0]
                ok = eligible(m, weeks)
                bcov = float(np.mean((g["y"] >= g["blo"]) & (g["y"] <= g["bhi"]))) if g["blo"].notna().all() else None
                kind = ("ml" if mm.startswith(("lightgbm", "ens_", "lgbm_")) else "stat") if ok else \
                       ("baseline" if bcov is not None and m["n"] >= 30 and weeks >= 8 and COVER[0] <= bcov <= COVER[1] else "")
                key = f"{kv[0]}|{kv[2]}" if keys == "geo" else f"{kv[0]}|L{int(kv[1])}"
                rq_ = resid.get(key, (None, None)); bq_ = base.get(key, (None, None))
                if (bq_[0] is None or not np.isfinite(bq_[0])) and g["blo"].notna().all():   # range actually used in the coverage test
                    bq_ = (float(g["blo"].median()), float(g["bhi"].median()))
                scores.append({"crop": kv[0], "level": int(kv[1]), "geo": kv[2] if keys == "geo" else "", "h": h, "weeks": weeks, **m,
                               "eligible": ok, "method": mm, "kind": kind, "baseline_coverage80": bcov,
                               "rlo": rq_[0], "rhi": rq_[1], "blo": bq_[0], "bhi": bq_[1],
                               "mae_lightgbm": float(np.mean(np.abs(g["pl"].values - g["y"].values)))})
        models[h] = ms
        o = overall[h]
        print(f"h={h:2d}d train {o['train_rows']:,} test {o['n']:,}  MAE {o['mae']:.4f} vs no change {o['mae_nochange']:.4f} "
              f"seasonal {o['mae_seasonal']:.4f} selected {o['mae_selected']:.4f}  80% cover {o['coverage80']:.2f}  {time.time() - t0:.0f}s", flush=True)
    return models, cal, pd.DataFrame(scores), overall, cats, ext_models


def save_models(models, cal, cats, overall, out_dir, version, ext_models=None):
    out_dir.mkdir(parents=True, exist_ok=True)
    blob = {"version": version, "feature_version": FEATURE_VERSION, "features": FEATURES, "cats": cats, "horizons": HZ,
            "ext": {str(h): {cfg: {"features": v["features"], "model": v["model"].booster_.model_to_string()} for cfg, v in d.items()}
                    for h, d in (ext_models or {}).items() if d},
            "routes": load_routes(),
            "calibration": {str(h): v for h, v in cal.items()}, "overall": {str(h): v for h, v in overall.items()},
            "models": {str(h): {str(q): m.booster_.model_to_string() for q, m in ms.items()} for h, ms in models.items()}}
    path = out_dir / "pooled_model.json.gz"
    with gzip.open(path, "wt") as f:
        json.dump(blob, f)
    return path


def load_models(path):
    import lightgbm as lgb
    with gzip.open(path, "rt") as f:
        blob = json.load(f)
    if blob.get("feature_version") != FEATURE_VERSION:
        return None
    blob["boosters"] = {int(h): {float(q): lgb.Booster(model_str=s) for q, s in qs.items()} for h, qs in blob.pop("models").items()}
    blob["ext_boosters"] = {int(h): {cfg: (v["features"], lgb.Booster(model_str=v["model"])) for cfg, v in d.items()}
                            for h, d in blob.pop("ext", {}).items()}
    return blob


THIN_MARKETS, THIN_DAYS = 2.0, 8          # another state is a farmer's reference only with >= 2 markets and 8 days in 60


def predict_latest(df, blob, scores, series=None, show_age_days=45, shadow_age_days=365):
    """Forecast from each series' newest price with the method chosen for that crop, geography and horizon.
    kind: "ml" (shared model or an ensemble with it), "stat" (seasonal / 90-day median / smoothing), "baseline" (no
    forecast: the usual range of moves, empirically checked), "" (nothing passed). ok = may be shown to farmers: the
    kind passed on this geography's own test rows, the price is at most 45 days old and the series is not thin.
    Everything else up to a year old is still written (ok = false): shadow forecasts, logged and checked later."""
    last = df.sort_values("t").groupby(["crop", "geo"]).tail(1)
    today = pd.Timestamp(datetime.now(timezone.utc).date())
    age = (today - pd.to_datetime(last["date"])).dt.days
    last = last[age <= shadow_age_days]
    age = age[age <= shadow_age_days]
    thin = set()
    if series is not None and "markets" in series:
        r = series[(series["level"] == "state") & (series["date"] > today - pd.Timedelta(days=60))]
        st = r.groupby(["crop", "geo"]).agg(days=("date", "nunique"), mk=("markets", "mean"))
        thin = {k for k, v in st.iterrows() if v["days"] < THIN_DAYS or v["mk"] < THIN_MARKETS}
    out = {}
    sg = scores[scores["geo"].fillna("") != ""] if len(scores) else scores
    sel = {(r.crop, r.geo, r.h): r for r in sg.itertuples()} if len(sg) else {}
    for h, bs in blob["boosters"].items():
        last = last.assign(seas=add_seasonal_frame(df, last, h))
        X = cat_frame(last[FEATURES], blob["cats"])
        pr = {q: b.predict(X) for q, b in bs.items()}
        ext_pr = {}
        for cfg, (cols, b) in blob.get("ext_boosters", {}).get(h, {}).items():
            if all(c in last.columns for c in cols):
                ext_pr[cfg] = b.predict(_ext_frame(last, cols, blob["cats"]))
        widen = blob["calibration"].get(str(h), {})
        sea = last["seas"].values
        ma = -np.nan_to_num(last["rel90"].values)
        sm = -np.nan_to_num(last["ewm_gap"].values)
        for i, r in enumerate(last.itertuples()):
            e = sel.get((r.crop, r.geo, h))
            meth = e.method if e is not None and isinstance(e.method, str) else "lightgbm"
            cand = {"lightgbm": pr[0.5][i], "seasonal": sea[i], "moving_avg90": ma[i], "smoothing": sm[i],
                    "ens_lgbm_seasonal": (pr[0.5][i] + sea[i]) / 2, "ens_lgbm_smoothing": (pr[0.5][i] + sm[i]) / 2}
            for cfg, v in ext_pr.items():
                cand[f"lgbm_{cfg}"] = v[i]
            mid = cand.get(meth, pr[0.5][i])
            if meth == "lightgbm":
                w = widen.get(f"{r.crop}|{r.geo}", widen.get(str(int(r.level)), widen.get(int(r.level), 0.0)))
                lo, hi = pr[0.1][i] - w, pr[0.9][i] + w
            else:
                lo = mid + (e.rlo if e is not None and pd.notna(e.rlo) else -0.1)
                hi = mid + (e.rhi if e is not None and pd.notna(e.rhi) else 0.1)
            lo, hi = min(lo, mid), max(hi, mid)
            kind = e.kind if e is not None and isinstance(e.kind, str) else ""
            if kind == "baseline":                       # no forecast: the usual range around today's price
                if pd.notna(e.blo) and pd.notna(e.bhi):
                    mid, lo, hi = 0.0, float(e.blo), float(e.bhi)
                    meth = "no_change"
                else:                                    # no tested range: never shown
                    kind = ""
            fresh = int(age.iloc[i]) <= show_age_days
            d = out.setdefault(r.crop, {}).setdefault(r.geo, {"level": int(r.level), "date": str(pd.Timestamp(r.date).date()),
                                                             "price": round(float(np.exp(r.logp)), 2), "fc": {}})
            d["fc"][str(h)] = {"lo": round(float(np.exp(lo)), 4), "mid": round(float(np.exp(mid)), 4), "hi": round(float(np.exp(hi)), 4),
                               "ok": bool(kind) and fresh and (r.crop, r.geo) not in thin, "kind": kind or "shadow", "method": meth}
            if (r.crop, r.geo) in thin:
                d["thin"] = True
            if not fresh:
                d["stale"] = True
    return out


_SEAS = {}


def _ext_frame(rows, cols, cats):
    X = rows[FEATURES + cols].copy()
    for c in CATS:
        X[c] = pd.Categorical(X[c].astype(str), categories=cats[c])
    return X


def add_seasonal_frame(df, rows, h):
    if h not in _SEAS:
        _SEAS[h] = pd.Series(add_seasonal(df, h), index=df.index)
    return _SEAS[h].reindex(rows.index).fillna(0).values


# ------------------------------------------------------------------ main
def main():
    ap_ = argparse.ArgumentParser()
    ap_.add_argument("--out", default=str(ROOT / "web" / "public" / "data" / "pooled"))
    ap_.add_argument("--quick", action="store_true", help="thin pre-2016 training rows (daily CI build)")
    ap_.add_argument("--champion", default="", help="previous published model (pooled_model.json.gz) for promotion/rollback")
    args = ap_.parse_args()
    out = Path(args.out)
    t0 = time.time()
    ap, live, inter = load_rows()
    print(f"Andhra rows {len(ap):,} (live {len(live):,}); interstate state-days {len(inter):,}")
    series = build_series(ap, inter)
    if os.environ.get("POOLED_TEST_CROPS"):          # smoke tests only: a few crops end to end
        series = series[series["crop"].isin(os.environ["POOLED_TEST_CROPS"].split(","))]
    df = build_frame(series)
    print(f"Series {df.groupby(['crop', 'geo']).ngroups:,}; origins {len(df):,}; {time.time() - t0:.0f}s")
    version = datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
    routes = load_routes()
    df, ext_cols = add_external(df, routes)
    if not ext_cols:
        routes = {}
    print(f"routes: {len(routes)} crop x level x horizon cells with an external group; external columns {len(ext_cols)}")
    models, cal, scores, overall, cats, ext_models = train_all(df, out, quick=args.quick, routes=routes, ext_cols=ext_cols)
    blob_path = save_models(models, cal, cats, overall, out, version, ext_models)
    blob = load_models(blob_path)
    # promotion: keep the previous model when the new one is clearly worse on the same test rows
    promoted, note = True, "first model"
    if args.champion and Path(args.champion).exists():
        champ = load_models(args.champion)
        if champ is None:
            note = "previous model used other features: replaced"
        else:
            worse = []
            for h in HZ:
                if h not in blob["boosters"] or h not in champ["boosters"]:
                    continue
                df["seas"] = add_seasonal(df, h)
                te = df[f"y{h}"].notna() & (df["date"] >= CUT_CAL)
                X = cat_frame(df.loc[te, FEATURES], cats)
                Xc = cat_frame(df.loc[te, FEATURES], champ["cats"])
                new = np.mean(np.abs(blob["boosters"][h][0.5].predict(X) - df.loc[te, f"y{h}"].values))
                old = np.mean(np.abs(champ["boosters"][h][0.5].predict(Xc) - df.loc[te, f"y{h}"].values))
                if new > old * 1.02:
                    worse.append(f"{h}d {new:.4f} > {old:.4f}")
            if worse:
                promoted, note = False, "kept previous model: new one worse at " + ", ".join(worse)
                blob = champ
                blob_path.write_bytes(Path(args.champion).read_bytes())
            else:
                note = "new model not worse than the previous one: promoted"
    print(note)
    preds = predict_latest(df, blob, scores, series)
    reg = {"version": blob["version"], "trained": version, "promoted": promoted, "note": note,
           "rule": f"shown when MAE <= {SHOW_GAIN} x no-change MAE, 80% range holds {COVER[0]:.0%}-{COVER[1]:.0%}, >= 30 test origins over >= 8 weeks",
           "split": {"train_until": str(CUT_TRAIN.date()), "calibration_until": str(CUT_CAL.date())},
           "overall": {str(h): v for h, v in overall.items()}}
    (out / "registry.json").write_text(json.dumps(reg, indent=1))
    scores.to_csv(out / "scores.csv", index=False)
    (out / "predictions.json").write_text(json.dumps({"version": blob["version"], "made": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                                                      "forecasts": preds}, separators=(",", ":")))
    counts = series.groupby(["crop", "level"]).agg(days=("date", "nunique"), first=("date", "min"), last=("date", "max")).reset_index()
    counts.to_csv(out / "series_counts.csv", index=False)
    print(f"Done in {time.time() - t0:.0f}s; forecasts for {len(preds)} crops")


if __name__ == "__main__":
    main()
