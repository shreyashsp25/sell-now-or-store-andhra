"""Compare forecasting models for the farmer forecast on the same unseen years.

Every model gets the same job as the app's model: from week t, predict the log price change to week t+h (h = 4, 8, 12)
in a district, using only data before the crop's cut week for training, and is scored on the weeks after the cut
(never seen in training). Score: mean absolute error of the log change (≈ % error), lower is better.

Models: no-change, seasonal guess (district x week-of-year median), current HistGradientBoosting (the app's model),
LightGBM, XGBoost, CatBoost, Random Forest (all on the app's features), and SARIMAX per district (ARIMA(1,0,1) on the
deviation from the yearly median, with yearly Fourier terms), fitted on the training years with its parameters then
kept fixed. Writes data/model_comparison.csv and prints a summary. Run: python pipeline/compare_models.py [--crops a,b]
"""
import argparse, time, warnings
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor

import build_models as BM

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
X = BM.FARMER_X


def models(leaf):
    import lightgbm as lgb, xgboost as xgb, catboost as cb
    return {
        "HistGradientBoosting (app)": lambda: HistGradientBoostingRegressor(loss="quantile", quantile=0.5, max_iter=200, learning_rate=0.03,
                                                                            max_leaf_nodes=7, min_samples_leaf=leaf, categorical_features=[3], random_state=0),
        "LightGBM": lambda: lgb.LGBMRegressor(objective="quantile", alpha=0.5, n_estimators=300, learning_rate=0.03, num_leaves=7,
                                              min_child_samples=leaf, verbose=-1, random_state=0),
        "XGBoost": lambda: xgb.XGBRegressor(objective="reg:quantileerror", quantile_alpha=0.5, n_estimators=300, learning_rate=0.03,
                                            max_depth=3, min_child_weight=leaf / 4, random_state=0),
        "CatBoost": lambda: cb.CatBoostRegressor(loss_function="Quantile:alpha=0.5", iterations=400, learning_rate=0.05, depth=4,
                                                 cat_features=[3], verbose=0, random_seed=0),
        "Random Forest": lambda: RandomForestRegressor(n_estimators=200, min_samples_leaf=leaf, max_features=None, n_jobs=-1, random_state=0),
    }


def sarimax_preds(d, cut, cal, h):
    """h-step SARIMAX forecasts of the log change for each (district, week) row of cal."""
    from statsmodels.tsa.statespace.sarimax import SARIMAX
    out = pd.Series(np.nan, index=cal.index)
    for dist, rows in cal.groupby("district"):
        s = np.log(d[dist]).dropna()
        s = s.asfreq("W-MON").interpolate(limit=8).dropna() if len(s) else s
        if len(s) < 120:
            continue
        woy = s.index.isocalendar().week.astype(int).clip(1, 52).to_numpy()
        ex = np.column_stack([np.sin(2 * np.pi * k * woy / 52) for k in (1, 2)] + [np.cos(2 * np.pi * k * woy / 52) for k in (1, 2)])
        tr = s.index < cut
        if tr.sum() < 104:
            continue
        try:
            res = SARIMAX(s[tr], exog=ex[tr], order=(1, 1, 1), trend="n").fit(disp=False, maxiter=60)
            full = res.apply(s, exog=ex)
        except Exception:
            continue
        pos = {w: i for i, w in enumerate(s.index)}
        for i, (w, p) in zip(rows.index, zip(rows["week"], rows["P"])):
            j = pos.get(w)
            if j is None or j + h >= len(s):
                continue
            # forecast from origin j using only data up to j (filtered state at j), fixed parameters
            fc = full.get_prediction(start=j + 1, end=j + h, dynamic=True).predicted_mean.iloc[-1]   # dynamic: only data up to week j is used
            out[i] = fc - s.iloc[j]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--crops", default="")
    ap.add_argument("--no-sarimax", action="store_true")
    a = ap.parse_args()
    panel = pd.read_parquet(DATA / "weekly_panel.parquet")
    panel = pd.concat([panel, pd.read_parquet(DATA / "extra_weekly_panel.parquet")], ignore_index=True)
    cuts = pd.read_csv(DATA / "split_info.csv", parse_dates=["cut_week"]).set_index("commodity")["cut_week"]
    extra = pd.read_csv(DATA / "extra_crops.csv", parse_dates=["cut_week"]).set_index("commodity")
    cuts = pd.concat([cuts, extra["cut_week"]])
    crops = a.crops.split(",") if a.crops else [c for c in cuts.index if c in set(panel["commodity"])]
    rows = []
    for crop in crops:
        t0 = time.time()
        d = BM.district_table(panel, crop, None)
        f = BM.farmer_frame(d)
        cut = cuts[crop]
        leaf = int(np.clip(len(f) // 40, 20, 200))
        for h in BM.H:
            r = f.dropna(subset=[f"t{h}"])
            early, cal = r[r["week"] < cut], r[r["week"] >= cut]
            if len(early) < 200 or len(cal) < 30:
                continue
            y = cal[f"t{h}"].to_numpy()
            seas = early.groupby(["district", "woy"])[f"t{h}"].median()
            preds = {"No change": np.zeros(len(y)),
                     "Seasonal guess": pd.Series([seas.get((dd, w), np.nan) for dd, w in zip(cal["district"], cal["woy"])]).fillna(early[f"t{h}"].median()).to_numpy()}
            for name, mk in models(leaf).items():
                try:
                    preds[name] = mk().fit(early[X], early[f"t{h}"]).predict(cal[X])
                except Exception as e:
                    print("  ", name, "failed:", e)
            if not a.no_sarimax:
                sp = sarimax_preds(d, cut, cal, h)
                ok = sp.notna().to_numpy()
                if ok.mean() > 0.5:
                    preds["SARIMAX"] = np.where(ok, sp.to_numpy(), preds["No change"])
            for name, p in preds.items():
                rows.append(dict(crop=crop, h=h, model=name, n=len(y), mae=float(np.mean(np.abs(p - y))),
                                 direction=float(np.mean(np.sign(p) == np.sign(y)))))
        print(f"{crop:28s} {time.time() - t0:5.1f}s", flush=True)
    out = pd.DataFrame(rows)
    out.to_csv(DATA / "model_comparison.csv", index=False)
    piv = out.pivot_table(index="model", columns="h", values="mae", aggfunc="mean")
    piv["all"] = out.groupby("model")["mae"].mean()
    wins = out.loc[out.groupby(["crop", "h"])["mae"].idxmin()].groupby("model").size()
    piv["best for (crop x horizon)"] = wins.reindex(piv.index).fillna(0).astype(int)
    print((piv.sort_values("all")).round(4).to_string())


if __name__ == "__main__":
    main()
