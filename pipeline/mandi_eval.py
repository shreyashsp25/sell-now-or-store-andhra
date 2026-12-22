"""Prompt 4: mandi-level and variety-level forecast evaluation (shared multi-series model with partial pooling).

Series (Agmarknet archive for Andhra, 2001 - Apr 2026; data/andhra_all_years_raw.parquet):
  mandi   : (crop, market)            daily median modal price
  variety : (crop, market, variety)   only labels as printed by the source; generic labels ("Other", "Local",
            "Common", "FAQ", "Desi") are not varieties and are skipped; "BPT" stays "BPT" (never BPT 5204)
plus the Andhra-wide series of the same crop (for the "rest of Andhra" features). One LightGBM per horizon and quantile
learns from all series together (crop / market / variety are categorical: partial pooling); 80% ranges are widened on
Jul 2021 - Dec 2022 (conformal, per level) and everything is scored on 2023 onwards. Held-out markets (10%, chosen by
a fixed seed) are removed from training to test new-market behaviour. A cell (crop x market [x variety] x horizon) is
"validated" with the app's rule: MAE <= 0.97 x no-change MAE, 80% range holding 65-95%, >= 30 test origins over >= 8 weeks.
Outputs: data/mandi_eval/summary.json, cells.csv. Nothing is published to the app by this script.
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pooled as P  # noqa: E402
from produce import COMMODITY_TO_CROP, PRODUCE, key as ckey  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "mandi_eval"
GENERIC = {"other", "local", "common", "faq", "desi", "medium", "small", "big", "average", "general", "(whole)", "whole"}
HS = (7, 30)
CAP = 25000


def series():
    a = pd.read_parquet(P.DATA / "andhra_all_years_raw.parquet", columns=["Market", "Commodity", "Variety", "Arrival_Date", "Modal_Price"])
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_ANON_KEY", "")
    if url and key:                     # daily live quotes after the archive ends (same columns, same rules)
        rows = P._get(url, key, "mandi_prices", "select=arrival_date,market,commodity,variety,modal_price,price_unit&crop=not.is.null"
                      f"&arrival_date=gt.{pd.to_datetime(a['Arrival_Date']).max().date()}&order=arrival_date")
        if rows:
            l = pd.DataFrame(rows)
            l = l[l["price_unit"].fillna("quintal") == "quintal"]
            a = pd.concat([a, pd.DataFrame({"Market": l["market"], "Commodity": l["commodity"], "Variety": l["variety"].fillna(""),
                                            "Arrival_Date": l["arrival_date"], "Modal_Price": pd.to_numeric(l["modal_price"], errors="coerce")})], ignore_index=True)
    a["crop"] = a["Commodity"].map(lambda c: COMMODITY_TO_CROP.get(ckey(c)))
    a = a[a["crop"].isin(PRODUCE.keys()) & (a["Modal_Price"] > 0)]
    a["date"] = pd.to_datetime(a["Arrival_Date"]); a["price"] = a["Modal_Price"].astype(float)
    a["market"] = a["Market"].str.replace(r"\s+APMC$", "", regex=True).str.strip()
    parts = []
    m = a.groupby(["crop", "market", "date"])["price"].median().reset_index()
    m["geo"], m["level"] = "M:" + m["market"], "mandi"
    parts.append(m)
    vn = a["Variety"].fillna("").str.strip().str.lower()
    # generic labels and labels that only repeat the commodity ("Paddy", "Cotton") are not varieties
    v = a[~vn.isin(GENERIC) & (vn != a["crop"].str.lower()) & (vn != a["Commodity"].str.strip().str.lower()) & (vn != "")]
    v = v.groupby(["crop", "market", "Variety", "date"])["price"].median().reset_index()
    v["geo"], v["level"] = "V:" + v["market"] + "|" + v["Variety"].str.strip(), "variety"
    parts.append(v)
    s = a.groupby(["crop", "date"])["price"].median().reset_index()
    s["geo"], s["level"] = "AP", "AP"
    parts.append(s)
    x = pd.concat(parts, ignore_index=True)[["crop", "geo", "date", "price", "level"]]
    med = x.groupby(["crop", "geo"])["price"].transform("median")
    x = x[(x["price"] >= 0.25 * med) & (x["price"] <= 4 * med)]
    return x.sort_values(["crop", "geo", "date"]).reset_index(drop=True)


def main():
    t0 = time.time()
    P.LEVELS.update({"mandi": 4, "variety": 5})
    s = series()
    print(f"series: mandi {s[s.level == 'mandi'].groupby(['crop', 'geo']).ngroups:,}, variety {s[s.level == 'variety'].groupby(['crop', 'geo']).ngroups:,}; "
          f"{time.time() - t0:.0f}s", flush=True)
    df = P.build_frame(s)
    df = df[df["level"].isin([4, 5])].reset_index(drop=True)       # AP rows only fed the "rest of Andhra" features
    df["mk"] = df["geo"].str.slice(2).str.split("|").str[0]
    mk = sorted(df["mk"].unique())
    held = set(np.random.default_rng(7).choice(mk, max(1, len(mk) // 10), replace=False))
    cats = {c: sorted(df[c].astype(str).unique()) for c in P.CATS}
    print(f"origins {len(df):,}; markets {len(mk)} (held out {len(held)}); {time.time() - t0:.0f}s", flush=True)
    cells, summ, pub = [], {}, {}
    d = pd.to_datetime(df["date"])
    for h in HS:
        df["seas"] = P.add_seasonal(df, h)
        td = pd.to_datetime(df[f"tdate{h}"].where(df[f"tdate{h}"] >= 0), unit="D")
        have = df[f"y{h}"].notna()
        tr = have & (td < P.CUT_TRAIN) & (~df["mk"].isin(held)) & (d >= pd.Timestamp("2008-01-01"))
        idx = np.flatnonzero(tr.values)
        rng = np.random.default_rng(h); keep = []
        for c in pd.unique(df["crop"].values[idx]):
            ii = idx[df["crop"].values[idx] == c]
            keep.append(ii if len(ii) <= CAP else rng.choice(ii, CAP, replace=False))
        idx = np.concatenate(keep)
        Xtr = P.cat_frame(df.loc[df.index[idx], P.FEATURES], cats); ytr = df[f"y{h}"].values[idx]
        ms = {q: P.fit_lgb(Xtr, ytr, q) for q in P.QS}
        ca = have & (d >= P.CUT_TRAIN) & (td < P.CUT_CAL)
        Xc = P.cat_frame(df.loc[ca, P.FEATURES], cats); yc = df.loc[ca, f"y{h}"].values
        pc = {q: ms[q].predict(Xc) for q in P.QS}
        lev_c = df.loc[ca, "level"].values
        widen = {int(lv): float(np.quantile(np.maximum(pc[0.1][lev_c == lv] - yc[lev_c == lv], yc[lev_c == lv] - pc[0.9][lev_c == lv]), 0.8))
                 for lv in (4, 5) if (lev_c == lv).sum() >= 50}
        te = have & (d >= P.CUT_CAL)
        Xt = P.cat_frame(df.loc[te, P.FEATURES], cats); yt = df.loc[te, f"y{h}"].values
        pt = {q: ms[q].predict(Xt) for q in P.QS}
        w = np.array([widen.get(int(lv), 0.0) for lv in df.loc[te, "level"].values])
        lo, hi = np.minimum(pt[0.1] - w, pt[0.5]), np.maximum(pt[0.9] + w, pt[0.5])
        t = df.loc[te, ["crop", "geo", "level", "mk", "date"]].assign(e=np.abs(pt[0.5] - yt), e0=np.abs(yt), cov=((yt >= lo) & (yt <= hi)).astype(float))
        t["held"] = t["mk"].isin(held)
        g = t.groupby(["crop", "geo", "level", "held"]).agg(n=("e", "size"), mae=("e", "mean"), mae_nochange=("e0", "mean"),
                                                           cover80=("cov", "mean"), weeks=("date", lambda x: pd.to_datetime(x).dt.to_period("W").nunique())).reset_index()
        g["validated"] = (g.n >= 30) & (g.weeks >= 8) & (g.mae <= 0.97 * g.mae_nochange) & g.cover80.between(0.65, 0.95)
        g["h"] = h
        cells.append(g)
        # live forecasts: newest origin of every series whose cell passed the rule, if its last quote is from the last 3 days
        newest = d.max()
        okc = set(map(tuple, g[g.validated & ~g.held][["crop", "geo"]].values))
        last = df[d >= newest - pd.Timedelta(days=3)].sort_values("date").groupby(["crop", "geo"]).tail(1)
        last = last[[(c, gg) in okc for c, gg in zip(last["crop"], last["geo"])]]
        if len(last):
            Xl = P.cat_frame(last[P.FEATURES], cats)
            pl = {q: ms[q].predict(Xl) for q in P.QS}
            wl = np.array([widen.get(int(lv), 0.0) for lv in last["level"].values])
            gi = g.set_index(["crop", "geo"])
            for j, r in enumerate(last.itertuples()):
                price = float(np.exp(r.logp)); st = gi.loc[(r.crop, r.geo)]
                lo_, mid_, hi_ = min(pl[0.1][j] - wl[j], pl[0.5][j]), pl[0.5][j], max(pl[0.9][j] + wl[j], pl[0.5][j])
                mk_, _, var_ = r.geo[2:].partition("|")
                ent = pub.setdefault(r.crop, {}).setdefault(r.geo, {"level": "mandi" if r.level == 4 else "variety", "market": mk_,
                                                                       "variety": var_ or None, "last_date": str(pd.Timestamp(r.date).date()),
                                                                       "last_price": round(price), "fc": {}})
                ent["fc"][str(h)] = {"mid": round(price * np.exp(mid_)), "lo": round(price * np.exp(lo_)), "hi": round(price * np.exp(hi_)),
                                     "mae": round(float(st.mae), 4), "mae_nochange": round(float(st.mae_nochange), 4),
                                     "cover80": round(float(st.cover80), 3), "n_test": int(st.n)}
        for lv, name in ((4, "mandi"), (5, "variety")):
            for hd in (False, True):
                x = t[(t.level == lv) & (t.held == hd)]; gg = g[(g.level == lv) & (g.held == hd)]
                if len(x):
                    summ[f"{name}|{h}|{'held_out_markets' if hd else 'seen_markets'}"] = {
                        "test_rows": int(len(x)), "mae": float(x.e.mean()), "mae_nochange": float(x.e0.mean()), "cover80": float(x["cov"].mean()),
                        "cells": int(len(gg)), "cells_validated": int(gg.validated.sum()),
                        "crops_with_validated_cell": int(gg[gg.validated].crop.nunique())}
        print(f"h={h}: train {len(idx):,}; " + "; ".join(f"{k}: MAE {v['mae']:.4f} vs {v['mae_nochange']:.4f}, cover {v['cover80']:.2f}, "
                                                        f"validated {v['cells_validated']}/{v['cells']} ({v['crops_with_validated_cell']} crops)"
                                                        for k, v in summ.items() if k.split('|')[1] == str(h)), flush=True)
    OUT.mkdir(parents=True, exist_ok=True)
    pd.concat(cells).to_csv(OUT / "cells.csv", index=False)
    (OUT / "summary.json").write_text(json.dumps(summ, indent=1))
    if PUBLISH:
        PUBLISH.parent.mkdir(parents=True, exist_ok=True)
        PUBLISH.write_text(json.dumps({"generated": pd.Timestamp.now(tz="UTC").isoformat(timespec="seconds"),
                                       "rule": "shown only for a mandi (or mandi + variety) whose own 2023+ test passed: MAE <= 0.97 x no change, "
                                               "80% range held 65-95%, >= 30 tests over >= 8 weeks; last quote within 3 days of the newest report (a forecast made from an older quote is not shown)",
                                       "horizons": list(HS), "forecasts": pub}, separators=(",", ":")))
        print(f"published {sum(len(v) for v in pub.values())} mandi/variety series for {len(pub)} crops -> {PUBLISH}")
    print(f"done {time.time() - t0:.0f}s")


PUBLISH = None

if __name__ == "__main__":
    import argparse
    ap_ = argparse.ArgumentParser(); ap_.add_argument("--publish", help="write live forecasts of validated series to this JSON")
    PUBLISH = Path(ap_.parse_args().publish) if ap_.parse_args().publish else None
    main()
