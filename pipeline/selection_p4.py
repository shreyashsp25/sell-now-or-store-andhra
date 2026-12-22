"""Prompt 4 (continued): crop-specific choice of external feature groups with independent validation.

Builds on pipeline/ablation.py (same cached rows and features) but answers the deployment question:
for each crop x geography level x horizon, does one external group beat prices-only reliably?
  train      target date before 2021-07-01
  selection  origins 2021-07-01 .. 2022-12-31 (target before 2023)   -> pick the best group
  validation origins 2023-01-01 .. 2023-12-31 (target before 2024)   -> the pick must hold here too
  test       origins from 2024-01-01 (never used to choose anything)  -> reported
A group is routed to a crop/level/horizon only if it is >= 2% better than prices-only on BOTH selection and validation
(n >= 30 each). Training rows: stratified by crop (all rows of rare crops, at most CAP per crop for common ones, the
same rows for every configuration), compared with the earlier 150,000-row random sample.
Publication safety: AP crop-report (scr_) features before 2023-24 have estimated publication dates; configuration D is
also run without them ("D_noSCR"). Groups whose gain depends on scr_ features are never routed.
Outputs: data/ablation/routing.csv (all candidates), data/ablation/routing.json (routed cells), printed summary.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ablation as AB  # noqa: E402
import pooled as P  # noqa: E402

VAL_END, TEST_START = pd.Timestamp("2024-01-01"), pd.Timestamp("2024-01-01")
OUT = AB.OUT


def configs(ext_cols):
    by = {}
    for c in ext_cols:
        by.setdefault(AB.group_of(c), []).append(c)
    g = lambda *names: [c for n in names for c in by.get(n, [])]   # noqa: E731
    return {"A": [], "C": g("weather_local", "weather_competing", "satellite"), "K": g("calendar"),
            "CK": g("weather_local", "weather_competing", "satellite", "calendar"),
            "D": g("production_india", "production_ap"),
            "D_noSCR": [c for c in g("production_india", "production_ap") if not c.startswith("scr_")],
            # AP crop reports (yield, production, area 2004-2025): as published (estimated dates before 2023-24) and
            # with every report made available 12 months later than estimated (conservative); only the latter is routable
            "D_SCR": [c for c in g("production_india", "production_ap") if not c.endswith("__c")],
            "D_SCRcons": [c for c in g("production_india", "production_ap") if not c.startswith("scr_") or c.endswith("__c")],
            "F": g("fx", "intl_price", "fertiliser_cost", "fuel_transport", "economy")}


def conservative_scr(ext):
    """scr_* features shifted 52 weeks later (each report treated as available a year after its estimated date)."""
    ext = ext.sort_values(["crop", "date"]).copy()
    cols = [c for c in ext.columns if c.startswith("scr_") and not c.endswith("__c")]
    sh = ext.groupby("crop")[cols].shift(52)
    sh.columns = [c + "__c" for c in cols]
    return pd.concat([ext, sh], axis=1)


def stratified(idx, crops, cap, seed):
    rng = np.random.default_rng(seed)
    keep = []
    for c in pd.unique(crops):
        ii = idx[crops == c]
        keep.append(ii if len(ii) <= cap else rng.choice(ii, cap, replace=False))
    return np.concatenate(keep)


def run(hs, cap):
    t0 = time.time()
    df = AB.pooled_frame()
    df = df[pd.to_datetime(df["date"]) >= AB.START].reset_index(drop=True)
    ext = AB.external_frame(sorted(df["crop"].unique()))
    ext = conservative_scr(ext)
    ext_cols = [c for c in ext.columns if c not in ("crop", "date") and not c.endswith("_age")]
    df = AB.join_external(df, ext).copy()
    cfg = configs(ext_cols)
    cats = {c: sorted(df[c].astype(str).unique()) for c in P.CATS}
    d = pd.to_datetime(df["date"])
    rows, used = [], {}
    for h in hs:
        df["seas"] = P.add_seasonal(df, h)
        td = pd.to_datetime(df[f"tdate{h}"].where(df[f"tdate{h}"] >= 0), unit="D")
        have = df[f"y{h}"].notna()
        tr_all = np.flatnonzero((have & (td < P.CUT_TRAIN)).values)
        tr = stratified(tr_all, df["crop"].values[tr_all], cap, h)
        masks = {"sel": have & (d >= P.CUT_TRAIN) & (td < P.CUT_CAL), "val": have & (d >= P.CUT_CAL) & (td < VAL_END),
                 "test": have & (d >= TEST_START)}
        print(f"h={h}: training rows {len(tr):,} (stratified, cap {cap}/crop) of {len(tr_all):,}; "
              f"crops {df['crop'].values[tr].astype(str).tolist().__len__() and len(set(df['crop'].values[tr]))}", flush=True)
        for name, cols in cfg.items():
            cols = AB.usable(cols, df.loc[df.index[tr], cols]) if cols else []
            used[f"{name}|{h}"] = cols
            if name != "A" and not cols:
                continue
            feats = P.FEATURES + cols
            t1 = time.time()
            m = P.fit_lgb(P.cat_frame(df.loc[df.index[tr], feats], cats), df[f"y{h}"].values[tr], 0.5)
            for part, mk in masks.items():
                p = m.predict(P.cat_frame(df.loc[mk, feats], cats))
                y = df.loc[mk, f"y{h}"].values
                g = df.loc[mk, ["crop", "level"]].assign(e=np.abs(p - y), e0=np.abs(y)).groupby(["crop", "level"]) \
                      .agg(n=("e", "size"), mae=("e", "mean"), mae_nochange=("e0", "mean")).reset_index()
                rows.append(g.assign(config=name, h=h, part=part))
            print(f"  {name}: {len(cols)} external features, {time.time() - t1:.0f}s", flush=True)
            pd.concat(rows).to_csv(OUT / "routing_raw.csv", index=False)
    (OUT / "routing_features.json").write_text(json.dumps(used, indent=1))
    decide(pd.concat(rows))
    print(f"done {time.time() - t0:.0f}s")


def decide(raw):
    w = raw.pivot_table(index=["crop", "level", "h", "config"], columns="part", values=["mae", "n", "mae_nochange"]).reset_index()
    w.columns = ["_".join(c).strip("_") for c in w.columns]
    out, routed = [], {}
    for (crop, lv, h), g in w.groupby(["crop", "level", "h"]):
        a = g[g.config == "A"]
        if a.empty:
            continue
        a = a.iloc[0]
        best = None
        for r in g[(g.config != "A") & (~g.config.isin(["D", "D_SCR"]))].itertuples():   # D / D_SCR: sensitivity only (dates)
            if any(pd.isna(v) for v in (r.n_sel, r.n_val, a.mae_sel, a.mae_val)):
                continue
            ok = (r.n_sel >= 30 and r.n_val >= 30 and r.mae_sel <= 0.98 * a.mae_sel and r.mae_val <= 0.98 * a.mae_val)
            if ok and (best is None or r.mae_sel < best.mae_sel):
                best = r
        rec = {"crop": crop, "level": int(lv), "h": int(h), "n_test": int(0 if pd.isna(a.get("n_test")) else a.get("n_test")),
               "mae_test_A": a.get("mae_test"), "nochange_test": a.get("mae_nochange_test"),
               "routed": best.config if best is not None else "A",
               "mae_test_routed": best.mae_test if best is not None else a.get("mae_test")}
        dn = g[g.config == "D_noSCR"]
        for nm in ("D_SCR", "D_SCRcons"):
            d = g[g.config == nm]
            if len(d) and len(dn):
                rec[f"{nm}_minus_DnoSCR_test"] = float(d.iloc[0].mae_test - dn.iloc[0].mae_test)
        out.append(rec)
        if best is not None:
            routed[f"{crop}|{int(lv)}|{int(h)}"] = best.config
    res = pd.DataFrame(out)
    res.to_csv(OUT / "routing.csv", index=False)
    (OUT / "routing.json").write_text(json.dumps({"rule": "external group routed only if >= 2% better than prices-only on "
                                                  "2021-07..2022 (selection) AND 2023 (validation); scored on 2024+",
                                                  "routes": routed}, indent=1))
    for h, g in res.groupby("h"):
        r = g[g.routed != "A"]
        wt = g.n_test.clip(lower=1)
        print(f"h={h}: routed {len(r)} of {len(g)} crop-levels {r.routed.value_counts().to_dict()}; test MAE all cells "
              f"{np.average(g.mae_test_A.fillna(0), weights=wt):.4f} -> {np.average(g.mae_test_routed.fillna(0), weights=wt):.4f}; "
              f"routed cells better on test {int((r.mae_test_routed < r.mae_test_A).sum())} of {len(r)}")
    return res


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--h", default="14,30,60,90")
    a.add_argument("--cap", type=int, default=5000)
    args = a.parse_args()
    run([int(x) for x in args.h.split(",")], args.cap)
