"""Which learner for the pooled model? Same rows, same features, same split as pooled.py (median forecasts only).
Also: cold start (crops left out of training entirely) and held-out districts.
Run: python pipeline/pooled_compare.py  [frame parquet from pooled.py --dump-frame]  -> data/pooled_comparison.csv"""
from __future__ import annotations

import os
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pooled as P  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
H_TEST = [7, 30]
COLD = ["Wheat", "Ragi", "Soyabean", "Green Gram", "Sesame", "Mango", "Banana", "Tamarind", "Maize", "Turmeric"]
HOLD_DIST = ["Kurnool", "West Godavari"]


def split(df, h):
    td = pd.to_datetime(df[f"tdate{h}"].where(df[f"tdate{h}"] >= 0), unit="D")
    have = df[f"y{h}"].notna()
    return have & (td < P.CUT_TRAIN), have & (df["date"] >= P.CUT_CAL)


def thin(df, tr, h, n=250_000):
    idx = np.flatnonzero(tr.values)
    if len(idx) > n:
        idx = np.random.default_rng(h).choice(idx, n, replace=False)
    return idx


def learners():
    import lightgbm as lgb
    from catboost import CatBoostRegressor
    from xgboost import XGBRegressor
    return {
        "LightGBM": lambda: lgb.LGBMRegressor(objective="l1", n_estimators=400, learning_rate=0.05, num_leaves=63, min_child_samples=50,
                                             subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1, n_jobs=os.cpu_count()),
        "CatBoost": lambda: CatBoostRegressor(loss_function="MAE", iterations=600, depth=8, learning_rate=0.08, verbose=0, thread_count=os.cpu_count()),
        "XGBoost": lambda: XGBRegressor(objective="reg:absoluteerror", n_estimators=400, learning_rate=0.05, max_depth=8, subsample=0.8,
                                        colsample_bytree=0.8, enable_categorical=True, tree_method="hist", n_jobs=os.cpu_count()),
        # HistGradientBoosting (the per-crop app model) is not in this comparison: on this frame scikit-learn 1.9.1 stops
        # while binning ("window shape cannot be larger than input array shape"), with categories or integer codes.
    }


def fit_predict(name, make, Xtr, ytr, Xte):
    m = make()
    if name == "CatBoost":
        Xtr, Xte = Xtr.copy(), Xte.copy()
        for c in P.CATS:
            Xtr[c], Xte[c] = Xtr[c].astype(str), Xte[c].astype(str)
        m.fit(Xtr, ytr, cat_features=P.CATS)
    elif name == "LightGBM":
        m.fit(Xtr, ytr, categorical_feature=P.CATS)
    elif name == "HistGB":                       # its categorical support fails on this many levels: integer codes instead
        Xtr, Xte = Xtr.copy(), Xte.copy()
        for c in P.CATS:
            Xtr[c], Xte[c] = Xtr[c].cat.codes, Xte[c].cat.codes
        m.fit(Xtr, ytr)
    else:
        m.fit(Xtr, ytr)
    return m.predict(Xte)


def main(frame):
    df = pd.read_parquet(frame)
    cats = {c: sorted(df[c].astype(str).unique()) for c in P.CATS}
    rows = []
    for h in H_TEST:
        df["seas"] = P.add_seasonal(df, h)
        tr, te = split(df, h)
        idx = thin(df, tr, h)
        Xtr = P.cat_frame(df.loc[df.index[idx], P.FEATURES], cats)
        ytr = df.loc[df.index[idx], f"y{h}"].values
        Xte = P.cat_frame(df.loc[te, P.FEATURES], cats)
        yte = df.loc[te, f"y{h}"].values
        crop_te = df.loc[te, "crop"].values
        base = {"No change": np.zeros(len(yte)), "Seasonal": df.loc[te, "seas"].values}
        for name, pr in base.items():
            rows.append({"case": "all", "h": h, "model": name, "mae": float(np.mean(np.abs(pr - yte))), "n": len(yte), "secs": 0})
        for name, make in learners().items():
            t0 = time.time()
            pr = fit_predict(name, make, Xtr, ytr, Xte)
            mae = float(np.mean(np.abs(pr - yte)))
            per_crop = pd.Series(np.abs(pr - yte)).groupby(crop_te).mean()
            nc = pd.Series(np.abs(yte)).groupby(crop_te).mean()
            rows.append({"case": "all", "h": h, "model": name, "mae": mae, "n": len(yte), "secs": round(time.time() - t0),
                         "crops_beating_nochange_3pct": int((per_crop <= 0.97 * nc).sum()), "crops": int(len(nc))})
            print(rows[-1], flush=True)
        # cold start: the crops never seen in training (LightGBM)
        make = learners()["LightGBM"]
        cold = df.loc[df.index[idx], "crop"].isin(COLD).values
        pr = fit_predict("LightGBM", make, Xtr[~cold], ytr[~cold], Xte)
        for c in COLD:
            k = crop_te == c
            if k.sum() >= 30:
                rows.append({"case": f"cold:{c}", "h": h, "model": "LightGBM (crop unseen)", "mae": float(np.mean(np.abs(pr[k] - yte[k]))),
                             "mae_nochange": float(np.mean(np.abs(yte[k]))), "n": int(k.sum())})
        # held-out districts (district rows of these districts removed from training)
        geo_tr = df.loc[df.index[idx], "geo"].isin(HOLD_DIST).values
        pr2 = fit_predict("LightGBM", make, Xtr[~geo_tr], ytr[~geo_tr], Xte)
        k = df.loc[te, "geo"].isin(HOLD_DIST).values
        rows.append({"case": "held-out districts", "h": h, "model": "LightGBM (districts unseen)", "mae": float(np.mean(np.abs(pr2[k] - yte[k]))),
                     "mae_nochange": float(np.mean(np.abs(yte[k]))), "n": int(k.sum())})
        print(rows[-1], flush=True)
    out = pd.DataFrame(rows)
    out.to_csv(ROOT / "data" / "pooled_comparison.csv", index=False)
    print(out.to_string())


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/pooled_frame.parquet")
