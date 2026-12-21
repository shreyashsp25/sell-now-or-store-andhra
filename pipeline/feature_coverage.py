"""Feature coverage for all 146 app crops (Prompt 3): per feature x crop, real coverage on a weekly grid, first / last value,
missing %, constant or unusable, real vs estimated, training and inference eligibility. Applies the relevance map, so a
feature counts only for crops it is meant for. Writes FEATURE_COVERAGE.csv (feature x crop) and a per-feature summary.

  SUPABASE_URL=... SUPABASE_ANON_KEY=... python3 pipeline/feature_coverage.py FEATURE_COVERAGE.csv
Rules: training-eligible = >= 52 weekly values before the Prompt 1 test split (2023-01-01) and not constant;
inference-eligible = a value on the latest grid date with age within the source's normal publication delay.
"""
import csv, json, os, sys
from pathlib import Path
import numpy as np
import pandas as pd
sys.path.insert(0, str(Path(__file__).parent))
import external_features as X  # noqa: E402
from produce import PRODUCE  # noqa: E402

MAX_AGE = {"fx": 10, "intl_price": 75, "fertiliser_cost": 75, "fuel_transport": 75, "economy": 90, "production_india": 800,
           "production_ap": 800, "trade_flows": 200, "weather_local": 10, "weather_competing": 10, "satellite": 60, "calendar": 400,
           "news_events": 40, "trade_policy": 4000, "other": 75}
ESTIMATE = ("psd_", "ndvi_")          # USDA current-year figures are estimates; NDVI windows with <50% clear pixels are estimates
SPLIT = pd.Timestamp("2023-01-01")
FAMILY_AGE = {"ap_": "ap_production_age", "scr_": "scr_age", "ndvi_ap": "ndvi_ap_age"}   # one age column per feature family


def main(out):
    data = X.load(os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"])
    dates = pd.date_range("2016-01-04", pd.Timestamp.today().normalize(), freq="W-MON")
    feat = X.build(list(PRODUCE), dates, data)
    last = feat["date"].max()
    rows, summ = [], {}
    cols = [c for c in feat.columns if c not in ("crop", "date") and not c.endswith("_age")]
    for col in cols:
        grp = next((g for p, g in X.GROUP_OF if col.startswith(p)), "other")
        for crop, g in feat.groupby("crop"):
            s = g.set_index("date")[col]
            v = s.dropna()
            if v.empty:
                continue
            age_col = col + "_age" if col + "_age" in g.columns else next((a for p, a in FAMILY_AGE.items() if col.startswith(p) and a in g.columns), None)
            stale = next((n for p, n in X.STALE.items() if col.startswith(p)), None)
            tr = v[v.index < SPLIT]
            constant = v.nunique() <= 1
            latest_ok = pd.notna(s.get(last)) and (age_col is None or (pd.notna(g.set_index("date")[age_col].get(last)) and g.set_index("date")[age_col].get(last) <= MAX_AGE.get(grp, 75)))
            r = {"feature": col, "group": grp, "crop": crop, "weeks_with_value": len(v), "first": str(v.index.min().date()), "last": str(v.index.max().date()),
                 "missing_pct": round(100 * (1 - len(v) / len(s)), 1), "constant": constant,
                 "kind": "estimate" if col.startswith(ESTIMATE) else ("derived" if any(k in col for k in ("_chg_", "_yoy", "_mom", "_anom", "days_")) else "observed"),
                 "training_eligible": (len(tr) >= 52 and not constant), "inference_eligible": bool(latest_ok and not constant and not stale),
                 "freshness_note": stale or ""}
            rows.append(r)
            sm = summ.setdefault(col, {"feature": col, "group": grp, "crops": 0, "train_crops": 0, "infer_crops": 0, "first": r["first"], "last": r["last"], "constant_crops": 0})
            sm["crops"] += 1; sm["train_crops"] += r["training_eligible"]; sm["infer_crops"] += r["inference_eligible"]; sm["constant_crops"] += constant
            sm["first"] = min(sm["first"], r["first"]); sm["last"] = max(sm["last"], r["last"])
    with open(out, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
    sm = sorted(summ.values(), key=lambda x: (x["group"], x["feature"]))
    Path(out).with_name("FEATURE_COVERAGE_SUMMARY.csv").write_text(
        "feature,group,crops_with_values,training_eligible_crops,inference_eligible_crops,first,last,constant_crops\n" +
        "".join(f"{x['feature']},{x['group']},{x['crops']},{x['train_crops']},{x['infer_crops']},{x['first']},{x['last']},{x['constant_crops']}\n" for x in sm))
    df = pd.DataFrame(rows)
    per_crop = df.groupby("crop").agg(features=("feature", "count"), train=("training_eligible", "sum"), infer=("inference_eligible", "sum"))
    print(f"defined features {len(cols)}; with values for at least one crop {len(summ)}; crops {feat['crop'].nunique()}")
    print("per crop: features with values min/median/max", int(per_crop.features.min()), int(per_crop.features.median()), int(per_crop.features.max()),
          "| training-eligible min/median/max", int(per_crop.train.min()), int(per_crop.train.median()), int(per_crop.train.max()),
          "| inference-eligible median", int(per_crop.infer.median()))
    print("features never training-eligible for any crop:", [x["feature"] for x in sm if x["train_crops"] == 0][:20])
    print("constant for all crops:", [x["feature"] for x in sm if x["constant_crops"] == x["crops"]])
    print(df.groupby("group").agg(features=("feature", "nunique"), crops=("crop", "nunique")).to_string())


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "FEATURE_COVERAGE.csv")
