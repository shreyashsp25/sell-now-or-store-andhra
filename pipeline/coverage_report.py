"""ALL_CROP_FORECAST_COVERAGE.csv: one row per crop in the app, from the files the build actually produced
(web/public/data/index.json, crops/*.json, pooled/scores.csv, pooled/series_counts.csv). Nothing is estimated here.
Run after build_models.py:  python pipeline/coverage_report.py [data dir] [out csv]"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
LEVEL = {0: "district", 1: "Andhra", 2: "other state", 3: "all-India"}
CATS_ORDER = ["validated_ml_crop_model", "validated_ml_shared_model", "validated_statistical", "baseline_outlook",
              "failed_validation", "missing_recent_observations"]
SUPPORTED = {"validated_ml_crop_model", "validated_ml_shared_model", "validated_statistical", "baseline_outlook"}


def main(data=ROOT / "web" / "public" / "data", out=ROOT / "ALL_CROP_FORECAST_COVERAGE.csv"):
    data = Path(data)
    idx = json.loads((data / "index.json").read_text())
    sc = pd.read_csv(data / "pooled" / "scores.csv") if (data / "pooled" / "scores.csv").exists() else pd.DataFrame()
    cnt = pd.read_csv(data / "pooled" / "series_counts.csv") if (data / "pooled" / "series_counts.csv").exists() else pd.DataFrame()
    reg = json.loads((data / "pooled" / "registry.json").read_text()) if (data / "pooled" / "registry.json").exists() else {}
    rows = []
    for c in idx["crops"]:
        name = c["name"]
        doc = json.loads((data / "crops" / f"{c['slug']}.json").read_text())
        own = doc.get("check") or {}
        own_mae = [v["mae"] for v in own.values() if v.get("mae") is not None]
        own_nc = [v["mae_nochange"] for v in own.values() if v.get("mae_nochange") is not None]
        k = cnt[cnt["crop"] == name] if len(cnt) else pd.DataFrame()
        days = {lv: int(k.loc[k["level"] == lv, "days"].sum()) for lv in ("district", "AP", "state", "IN")} if len(k) else {}
        s = sc[(sc["crop"] == name) & (sc["geo"].fillna("") == "")] if len(sc) else pd.DataFrame()
        ok = s[s["eligible"]] if len(s) else s
        ol = doc.get("outlook") or {}
        geos = ol.get("geos", [])
        shown = sorted({int(h) for g in geos for h, v in g["fc"].items() if v["ok"]})
        kinds = {v.get("kind", "ml") for g in geos for v in g["fc"].values() if v["ok"]}
        regional = any(v["ok"] for g in geos if g["level"] >= 2 for v in g["fc"].values())
        fresh = [g for g in geos if not g.get("stale")]
        if c["tier"] != "prices":
            cat = "validated_ml_crop_model"
        elif "ml" in kinds:
            cat = "validated_ml_shared_model"
        elif "stat" in kinds:
            cat = "validated_statistical"
        elif "baseline" in kinds:
            cat = "baseline_outlook"
        elif not fresh:
            cat = "missing_recent_observations"
        else:
            cat = "failed_validation"
        levels_ok = sorted({LEVEL[int(lv)] for lv in ok["level"]}) if len(ok) else []
        best = ok.sort_values(["level", "h"]).iloc[0] if len(ok) else None
        lim = []
        if c["tier"] == "prices":
            lim.append("no crop-specific model passed its test (or too little Andhra history)")
        if not len(s):
            lim.append("no test rows after 2023 at any level: no tested outlook")
        elif not len(ok):
            lim.append("outlook tested but did not beat 'no change' by 3% with a calibrated range")
        if days.get("district", 0) + days.get("AP", 0) == 0:
            lim.append("no Andhra prices")
        if days.get("state", 0) == 0:
            lim.append("other-state history not downloaded yet")
        if not geos:
            lim.append("no geography with a price in the last 45 days")
        rows.append({
            "crop": name, "group": c["group"], "app_tier": c["tier"],
            "own_model": "per-crop HistGradientBoosting 4/8/12 weeks" if c["tier"] != "prices" else "none",
            "own_model_mae": round(sum(own_mae) / len(own_mae), 4) if own_mae else None,
            "own_model_mae_nochange": round(sum(own_nc) / len(own_nc), 4) if own_nc else None,
            "andhra_district_days": days.get("district", 0), "andhra_state_days": days.get("AP", 0),
            "other_state_days": days.get("state", 0), "all_india_days": days.get("IN", 0),
            "pooled_model": reg.get("version", ""), "pooled_levels_tested": ";".join(sorted({LEVEL[int(l)] for l in s["level"]})) if len(s) else "",
            "pooled_levels_passed": ";".join(levels_ok), "horizons_shown_days": ";".join(map(str, shown)),
            "geographies_with_recent_price": ";".join(g["geo"] for g in geos),
            "example_level": LEVEL[int(best["level"])] if best is not None else "", "example_h_days": int(best["h"]) if best is not None else None,
            "example_mae": round(float(best["mae"]), 4) if best is not None else None,
            "example_mae_nochange": round(float(best["mae_nochange"]), 4) if best is not None else None,
            "example_coverage80": round(float(best["coverage80"]), 3) if best is not None else None,
            "category": cat, "regional_outlook": regional, "shadow_forecasts": bool(geos),
            "methods_shown": ";".join(sorted({f"{h}d:{'no_change_baseline' if v.get('kind') == 'baseline' else v.get('method', 'lightgbm')}" for g in geos for h, v in g["fc"].items() if v["ok"]}, key=lambda x: int(x.split('d')[0]))),
            "decision_support": "quantity, storage costs, break-even, what-if" + ("" if not c["perishable"] else " (no storage: perishable)"),
            "limitations": "; ".join(lim),
        })
    df = pd.DataFrame(rows)
    prev = Path(str(out) + ".prev")
    if prev.exists():                                  # yesterday's published file, downloaded by the build
        p = pd.read_csv(prev)
        before = set(p.loc[p.get("category", pd.Series(dtype=str)).fillna("").isin(SUPPORTED), "crop"]) if "category" in p else \
            set(p.loc[(p["app_tier"] != "prices") | p["horizons_shown_days"].fillna("").ne(""), "crop"])
    else:
        before = None
    df["newly_eligible"] = df["crop"].map(lambda c: before is not None and c not in before) & df["category"].isin(SUPPORTED)
    df.to_csv(out, index=False)
    summary = {"date": pd.Timestamp.now(tz="Asia/Kolkata").strftime("%Y-%m-%d %H:%M IST"), "total_commodities": int(len(df)),
               **{k: int((df["category"] == k).sum()) for k in CATS_ORDER},
               "regional_outlooks": int(df["regional_outlook"].sum()), "experimental_shadow_forecasts": int(df["shadow_forecasts"].sum()),
               "newly_eligible": sorted(df.loc[df["newly_eligible"], "crop"].tolist()) if before is not None else "no previous report",
               "remaining_unsupported": int((~df["category"].isin(SUPPORTED)).sum())}
    Path(out).with_name("COVERAGE_DAILY.json").write_text(json.dumps(summary, indent=1))
    print(json.dumps(summary))
    return df


if __name__ == "__main__":
    main(*(sys.argv[1:3]))
