"""Prompt 4: which external feature groups actually improve price forecasts? (feature-group ablation)

Same rows, same split, same learner for every configuration; only the feature set changes.
  rows   : pooled-model origins (pipeline/pooled.py) from 2016-01-01 (external data start), all crops and geographies
  train  : target date before 2021-07-01;  test: origins from 2023-01-01 (never used for fitting or choosing)
  learner: LightGBM median (L1), the production pooled settings
  configs: A prices only (the production feature set) | B + arrivals (not available: no arrival column in the archive)
           C + weather & satellite | D + production & yield | E + trade flows | F + economy (FX, world prices, fuel,
           fertiliser, inflation) | G + policy & verified events | K + calendar | H all compatible groups
External features come from pipeline/external_features.py on a weekly (Monday) grid and are joined as of the last
Monday on or before each origin, so nothing published after the origin is used. Constant or nearly empty columns
(in the training rows) are dropped per configuration.
Outputs (data/ablation/): results.csv (overall per config x horizon), per_crop.csv, summary.json.
  SUPABASE_URL=... SUPABASE_ANON_KEY=... python3 pipeline/ablation.py [--h 7,30,90]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pooled as P  # noqa: E402
import external_features as X  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "data" / "cache"
OUT = ROOT / "data" / "ablation"
START = pd.Timestamp("2016-01-01")
GROUPS = {"C": ("weather_local", "weather_competing", "satellite"), "D": ("production_india", "production_ap"),
          "E": ("trade_flows",), "F": ("fx", "intl_price", "fertiliser_cost", "fuel_transport", "economy"),
          "G": ("trade_policy", "news_events"), "K": ("calendar",)}
FOCUS = ["Paddy", "Wheat", "Rice", "Cotton", "Dry Chillies", "Green Chilli", "Groundnut", "Turmeric", "Cashewnuts", "Mango",
         "Maize", "Tomato", "Coconut", "Onion", "Bengal Gram", "Black Gram"]


def group_of(col):
    return next((g for p, g in X.GROUP_OF if col.startswith(p)), "other")


def pooled_frame(refresh=False):
    f = CACHE / "pooled_frame.parquet"
    if f.exists() and not refresh:
        return pd.read_parquet(f)
    ap, live, inter = P.load_rows()
    df = P.build_frame(P.build_series(ap, inter))
    CACHE.mkdir(parents=True, exist_ok=True)
    df.to_parquet(f, index=False)
    return df


def external_frame(crops, refresh=False):
    f = CACHE / "external_weekly.parquet"
    if f.exists() and not refresh:
        return pd.read_parquet(f)
    data = X.load(os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"])
    dates = pd.date_range("2015-12-28", pd.Timestamp.today().normalize(), freq="W-MON")
    feat = X.build(list(crops), dates, data)
    for c in feat.columns:
        if c not in ("crop", "date"):
            feat[c] = pd.to_numeric(feat[c], errors="coerce").astype("float32")
    feat.to_parquet(f, index=False)
    return feat


def join_external(df, ext):
    ext = ext.rename(columns={"date": "wk"}).sort_values("wk")
    ext["wk"] = pd.to_datetime(ext["wk"]).astype("datetime64[ns]")
    d = df.assign(date=pd.to_datetime(df["date"]).astype("datetime64[ns]")).sort_values("date")
    m = pd.merge_asof(d, ext, left_on="date", right_on="wk", by="crop", direction="backward", tolerance=pd.Timedelta(days=6))
    return m.drop(columns=["wk"]).sort_values(["crop", "geo", "t"]).reset_index(drop=True)


def usable(cols, Xtr):
    keep = []
    for c in cols:
        v = Xtr[c]
        if v.notna().mean() < 0.02 or v.nunique(dropna=True) <= 1:
            continue
        keep.append(c)
    return keep


SAMPLE = 0
REFRESH_EXT = False


def select(pc):
    """Per crop x level x horizon: an external group is chosen only if it beat prices-only by >= 2% on the calibration
    years (Jul 2021 - Dec 2022, n >= 30); the choice is then scored once on 2023+ (no selection on test rows)."""
    out = []
    pc = pc.reset_index(drop=True)
    for (crop, lv, h), g in pc.groupby(["crop", "level", "h"]):
        a = g[g.config == "A"]
        if a.empty:
            continue
        a = a.iloc[0]
        cand = g[(g.config != "A") & (g.n_cal >= 30)]
        best = a
        if len(cand) and a.n_cal >= 30:
            b = cand.loc[cand.mae_cal.idxmin()]
            if b.mae_cal <= 0.98 * a.mae_cal:
                best = b
        out.append({"crop": crop, "level": int(lv), "h": int(h), "n": int(a.n), "chosen": best.config,
                    "mae_A": a.mae, "mae_chosen": best.mae, "mae_nochange": a.mae_nochange})
    sel = pd.DataFrame(out)
    sel.to_csv(OUT / "selection.csv", index=False)
    for h, g in sel.groupby("h"):
        w = g.n
        print(f"h={h}: prices-only MAE {np.average(g.mae_A, weights=w):.4f} -> per-crop selected {np.average(g.mae_chosen, weights=w):.4f} "
              f"(no change {np.average(g.mae_nochange, weights=w):.4f}); external group chosen for {int((g.chosen != 'A').sum())} of {len(g)} "
              f"crop-levels: {g[g.chosen != 'A'].chosen.value_counts().to_dict()}", flush=True)
    return sel


def run(hs, refresh=False):
    t0 = time.time()
    df = pooled_frame(refresh)
    df = df[pd.to_datetime(df["date"]) >= START].reset_index(drop=True)
    ext = external_frame(sorted(df["crop"].unique()), refresh or REFRESH_EXT)
    ext_cols = [c for c in ext.columns if c not in ("crop", "date") and not c.endswith("_age")]
    df = join_external(df, ext).copy()
    print(f"rows {len(df):,} from {START.date()}, external columns {len(ext_cols)}; {time.time() - t0:.0f}s", flush=True)
    by_group = {}
    for c in ext_cols:
        by_group.setdefault(group_of(c), []).append(c)
    configs = {"A": []}
    for k, gs in GROUPS.items():
        configs[k] = [c for g in gs for c in by_group.get(g, [])]
    configs["H"] = [c for k in GROUPS for c in configs[k]]
    cats = {c: sorted(df[c].astype(str).unique()) for c in P.CATS}
    res, per_crop, used = [], [], {}
    for h in hs:
        df["seas"] = P.add_seasonal(df, h)
        td = pd.to_datetime(df[f"tdate{h}"].where(df[f"tdate{h}"] >= 0), unit="D")
        have = df[f"y{h}"].notna()
        tr, te = have & (td < P.CUT_TRAIN), have & (pd.to_datetime(df["date"]) >= P.CUT_CAL)
        if SAMPLE and tr.sum() > SAMPLE:          # the same random training rows for every configuration (fair, faster)
            idx = np.flatnonzero(tr.values); keep = np.random.default_rng(h).choice(idx, SAMPLE, replace=False)
            tr = pd.Series(False, index=df.index); tr.iloc[keep] = True
        ca = have & (pd.to_datetime(df["date"]) >= P.CUT_TRAIN) & (td < P.CUT_CAL)
        ytr, yte, lp = df.loc[tr, f"y{h}"].values, df.loc[te, f"y{h}"].values, df.loc[te, "logp"].values
        yca = df.loc[ca, f"y{h}"].values
        meta = df.loc[te, ["crop", "level"]].reset_index(drop=True)
        meta_c = df.loc[ca, ["crop", "level"]].reset_index(drop=True)
        for name, cols in configs.items():
            cols = usable(cols, df.loc[tr, cols]) if cols else []
            used[f"{name}|{h}"] = cols
            if name != "A" and not cols:
                res.append({"config": name, "h": h, "features": 0, "note": "no usable feature in the training years"})
                continue
            t1 = time.time()
            feats = P.FEATURES + cols
            m = P.fit_lgb(P.cat_frame(df.loc[tr, feats], cats), ytr, 0.5)
            p = m.predict(P.cat_frame(df.loc[te, feats], cats))
            e = np.abs(p - yte)
            ec = np.abs(m.predict(P.cat_frame(df.loc[ca, feats], cats)) - yca)
            r = {"config": name, "h": h, "features": len(cols), "train_rows": int(tr.sum()), "test_rows": int(te.sum()),
                 "mae": float(e.mean()), "mae_nochange": float(np.abs(yte).mean()),
                 "wape": float(np.sum(np.abs(np.exp(lp + p) - np.exp(lp + yte))) / np.sum(np.exp(lp + yte))),
                 "direction": float(np.mean(np.sign(p[np.abs(yte) > 0.01]) == np.sign(yte[np.abs(yte) > 0.01]))),
                 "seconds": round(time.time() - t1)}
            if name != "A":
                imp = pd.Series(m.booster_.feature_importance("gain"), index=feats)
                r["top_external"] = ";".join(imp[cols].sort_values(ascending=False).head(5).index)
                r["external_gain_share"] = float(imp[cols].sum() / imp.sum())
            res.append(r)
            g = meta.assign(e=e, e0=np.abs(yte)).groupby(["crop", "level"]).agg(n=("e", "size"), mae=("e", "mean"), mae_nochange=("e0", "mean")).reset_index()
            gc = meta_c.assign(e=ec).groupby(["crop", "level"]).agg(n_cal=("e", "size"), mae_cal=("e", "mean")).reset_index()
            per_crop.append(g.merge(gc, on=["crop", "level"], how="left").assign(config=name, h=h))
            print(f"h={h} {name}: {len(cols)} ext features, MAE {r['mae']:.4f} (no change {r['mae_nochange']:.4f}) {r['seconds']}s", flush=True)
            OUT.mkdir(parents=True, exist_ok=True)
            pd.DataFrame(res).to_csv(OUT / "results.csv", index=False)
            pd.concat(per_crop).to_csv(OUT / "per_crop.csv", index=False)
    (OUT / "features_used.json").write_text(json.dumps(used, indent=1))
    select(pd.concat(per_crop))
    print(f"done in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--h", default="7,30,90")
    a.add_argument("--refresh", action="store_true")
    a.add_argument("--refresh-ext", action="store_true", help="rebuild only the external feature cache")
    a.add_argument("--sample", type=int, default=0, help="training rows per horizon (same rows for all configs)")
    args = a.parse_args()
    SAMPLE = args.sample
    REFRESH_EXT = args.refresh_ext
    run([int(x) for x in args.h.split(",")], args.refresh)
