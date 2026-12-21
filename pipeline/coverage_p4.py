"""Prompt 4 additions to ALL_CROP_FORECAST_COVERAGE.csv (one row per app crop; the Prompt 2 columns are kept as they are).
Added: external features available / training-eligible (FEATURE_COVERAGE.csv), the features the production model uses,
the ablation result per horizon (data/ablation/selection.csv: external group chosen on the 2021-22 calibration years and
its 2023+ test MAE vs prices only), AP Season and Crop Report years with checked values, forecast / sell-or-store
eligibility. Nothing here changes what the app shows.
  python3 pipeline/coverage_p4.py
"""
import json
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
LEVEL = {0: "district", 1: "AP", 2: "state", 3: "IN"}


def main():
    cov = pd.read_csv(ROOT / "ALL_CROP_FORECAST_COVERAGE.csv")
    cov = cov[[c for c in cov.columns if not c.startswith("p4_")]]
    fc = pd.read_csv(ROOT / "FEATURE_COVERAGE.csv")
    avail = fc.groupby("crop").feature.nunique()
    train = fc[fc.training_eligible.astype(str) == "True"].groupby("crop").feature.nunique()
    scr = fc[fc.feature.str.startswith("scr_")].groupby("crop")["first"].min()
    sel = pd.read_csv(ROOT / "data" / "ablation" / "selection.csv")
    rows = []
    for crop in cov.crop:
        s = sel[sel.crop == crop]
        def h(hz):
            g = s[s.h == hz]
            if g.empty:
                return ""
            parts = []
            for r in g.itertuples():
                gain = 1 - r.mae_chosen / r.mae_A
                parts.append(f"{LEVEL[r.level]}:{r.chosen}{'' if r.chosen == 'A' else f'({gain:+.1%})'}")
            return ";".join(parts)
        rows.append({"crop": crop, "p4_external_features_available": int(avail.get(crop, 0)),
                     "p4_external_features_training_eligible": int(train.get(crop, 0)),
                     "p4_features_used_in_production": "prices only (pooled LightGBM feature set v1); external groups not promoted",
                     "p4_ablation_7d": h(7), "p4_ablation_30d": h(30), "p4_ablation_90d": h(90),
                     "p4_scr_features_from": scr.get(crop, ""),
                     "p4_sell_or_store": "forecast-based" if str(cov.loc[cov.crop == crop, "category"].iloc[0]).startswith("validated") else "break-even and what-if only"})
    out = cov.merge(pd.DataFrame(rows), on="crop", how="left")
    out.to_csv(ROOT / "ALL_CROP_FORECAST_COVERAGE.csv", index=False)
    print(out.category.value_counts().to_dict())
    print(out.p4_sell_or_store.value_counts().to_dict())


if __name__ == "__main__":
    main()
