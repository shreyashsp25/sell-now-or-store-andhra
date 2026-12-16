"""Weekly price panel for the crops beyond the 25 of the research notebooks.

The cleaning repeats Notebook 2 step by step (types, ' APMC' names, period, validation, duplicates, specialty
varieties, entry errors, core markets, gaps of <= 8 weeks filled by linear interpolation - the method Notebook 2
found best), the monthly table repeats Notebook 3, the train/test cut repeats Notebook 4 (70% of usable rows
before the cut) and the harvest months repeat Notebook 6. Every step works crop by crop, so running it on the
extra crops gives the same result as if they had been in the notebooks.

A crop is cleaned here when its history could support a model: >= 10 years and >= 400 weeks of prices, and one
price unit across markets (median yearly p90/p10 spread of market prices < 5, Notebook 1's unit test).
Whether it is then shown with advice is decided by build_models.py after testing the model.

Run once after new history is added:  python pipeline/extra_crops.py
Writes data/extra_weekly_panel.parquet, data/extra_market_month.parquet, data/extra_crops.csv
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
sys.path[:0] = [str(ROOT / "pipeline"), str(ROOT / "notebooks")]
from produce import PRODUCE, ORIGINAL_25, COMMODITY_TO_CROP, key  # noqa: E402
from apconfig import REGION  # noqa: E402

MAX_H, MAX_GAP = 12, 8
PANEL_START, ERA_SPLIT = pd.Timestamp("2005-01-03"), pd.Timestamp("2018-01-01")


def candidates(raw: pd.DataFrame) -> pd.DataFrame:
    d = raw[(raw["Modal_Price"] >= 100) & (raw["date"] >= "2003-01-01")]
    d = d.assign(year=d["date"].dt.year, wk=d["date"].dt.to_period("W"))
    g = d.groupby("crop")
    stats = pd.DataFrame({"records": g.size(), "years": g["year"].nunique(), "weeks": g["wk"].nunique(),
                          "weeks_since_2018": d[d["year"] >= 2018].groupby("crop")["wk"].nunique()}).fillna(0)
    my = d.groupby(["crop", "year", "Market"])["Modal_Price"].median()
    spread = my.groupby(level=[0, 1]).agg(lambda s: s.quantile(0.9) / s.quantile(0.1) if len(s) >= 5 else np.nan)
    stats["spread"] = spread.groupby(level=0).median()
    stats["one_unit"] = stats["spread"].fillna(1) < 5
    stats["history_ok"] = (stats["years"] >= 10) & (stats["weeks"] >= 400) & stats["one_unit"]
    return stats


def clean(raw: pd.DataFrame) -> pd.DataFrame:
    df = raw.drop(columns=["crop_key"]).copy()
    df.columns = [c.lower() for c in df.columns]
    df = df.rename(columns={"arrival_date": "date"})
    for c in ["state", "district", "market", "commodity", "variety", "grade"]:
        df[c] = df[c].astype(str).str.strip().str.replace(r"\s+", " ", regex=True)
    df["commodity"] = df["crop"]
    df = df.drop(columns=["crop"])
    for c in ["min_price", "max_price", "modal_price"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["market"] = df["market"].str.replace(r"\s+APMC$", "", regex=True)          # 1b
    df["region"] = df["district"].map(REGION)
    df = df[df["date"] >= "2003-01-01"].copy()                                       # 2
    df = df[df["modal_price"].notna() & (df["modal_price"] > 0)]                     # 3a
    df = df[df["modal_price"] >= 100].copy()
    for f in ["flag_bound_missing", "flag_swapped", "flag_modal_outside"]:
        df[f] = False
    for col in ["min_price", "max_price"]:                                           # 3b
        bad = df[col].isna() | (df[col] <= 0)
        df.loc[bad, col] = np.nan
        df.loc[bad, "flag_bound_missing"] = True
    swap = df["min_price"] > df["max_price"]                                         # 3c
    df.loc[swap, ["min_price", "max_price"]] = df.loc[swap, ["max_price", "min_price"]].values
    df.loc[swap, "flag_swapped"] = True

    key_cols = ["market", "commodity", "variety", "grade", "date"]
    content = ["state", "district"] + key_cols + ["min_price", "max_price", "modal_price"]
    df = df.drop_duplicates(subset=content).copy()                                   # 4a

    def merge_conflicts(df):
        if "flag_conflict_merged" not in df.columns:
            df = df.assign(flag_conflict_merged=False)
        conflict = df.duplicated(subset=key_cols, keep=False)
        flag_cols = [c for c in df.columns if c.startswith("flag_")]
        agg = {"state": "first", "district": "first", "region": "first", "commodity_code": "first",
               "min_price": "median", "max_price": "median", "modal_price": "median", **{c: "max" for c in flag_cols}}
        agg = {k: v for k, v in agg.items() if k in df.columns}
        merged = df[conflict].groupby(key_cols, as_index=False).agg(agg)
        merged["flag_conflict_merged"] = True
        return pd.concat([df[~conflict], merged], ignore_index=True)

    df = merge_conflicts(df)                                                         # 4b
    df["ym"] = df["date"].dt.to_period("M")                                          # 5a specialty varieties
    df["rel_price"] = df["modal_price"] / df.groupby(["commodity", "market", "ym"])["modal_price"].transform("median")
    vc = df.groupby(["commodity", "variety"]).agg(median_ratio=("rel_price", "median"))
    removed = vc[~vc["median_ratio"].between(0.8, 1.25)].index
    df = df[~df.set_index(["commodity", "variety"]).index.isin(removed)].copy()
    rare = df.groupby(["commodity", "variety"])["variety"].transform("size") < 100   # 5b
    df.loc[rare, "variety"] = "Other"
    df["grade"] = df["grade"].where(df["grade"].isin(["FAQ", "Medium"]), "Other")    # 5c
    df = merge_conflicts(df.drop(columns=["rel_price"]))                             # 5d

    df["year"] = df["date"].dt.year                                                  # 6 entry errors
    df["week"] = df["date"].dt.to_period("W").dt.start_time
    logp = np.log(df["modal_price"])
    grp = ["commodity", "market", "variety", "year"]
    med = logp.groupby([df[c] for c in grp]).transform("median")
    own_ratio = np.exp(logp - med)
    state_ratio = df["modal_price"] / df.groupby(["commodity", "week"])["modal_price"].transform("median")
    own_my = np.exp(logp - logp.groupby([df["commodity"], df["market"], df["year"]]).transform("median"))
    far_state = (state_ratio >= 3) | (state_ratio <= 1 / 3)
    far_own = (own_ratio >= 5) | (own_ratio <= 0.2) | (own_my >= 2.5) | (own_my <= 0.4)
    entry_error = (far_state & far_own) | (state_ratio >= 5) | (state_ratio <= 0.2)
    return df[~entry_error].copy()


def weekly_panel(df: pd.DataFrame, panel_end: pd.Timestamp) -> pd.DataFrame:
    weeks = pd.date_range(PANEL_START, panel_end, freq="W-MON")
    p = df[df["week"] >= PANEL_START]
    weekly = (p.groupby(["commodity", "market", "week"])
                .agg(price=("modal_price", "median"), n_reports=("modal_price", "size"), district=("district", "first"))
                .reset_index())
    n_early, n_late = (weeks < ERA_SPLIT).sum(), (weeks >= ERA_SPLIT).sum()
    cov = pd.DataFrame({
        "early": weekly[weekly["week"] < ERA_SPLIT].groupby(["commodity", "market"]).size() / n_early,
        "late": weekly[weekly["week"] >= ERA_SPLIT].groupby(["commodity", "market"]).size() / n_late}).fillna(0)
    core = cov[(cov["early"] >= 0.4) | (cov["late"] >= 0.4)].reset_index()[["commodity", "market"]]
    grid = core.merge(pd.DataFrame({"week": weeks}), how="cross")
    panel = grid.merge(weekly, on=["commodity", "market", "week"], how="left")
    panel["district"] = panel.groupby(["commodity", "market"])["district"].transform(lambda s: s.ffill().bfill())
    panel["region"] = panel["district"].map(REGION)
    panel["n_reports"] = panel["n_reports"].fillna(0).astype(int)
    panel = panel.sort_values(["commodity", "market", "week"]).reset_index(drop=True)
    filled = panel.groupby(["commodity", "market"])["price"].transform(lambda s: s.interpolate(limit_area="inside"))

    def run_lengths(s):
        isna = s.isna()
        return isna.groupby((~isna).cumsum()).transform("sum").where(isna, 0)

    gap_len = panel.groupby(["commodity", "market"])["price"].transform(run_lengths)
    fill_here = panel["price"].isna() & (gap_len <= MAX_GAP) & filled.notna()
    panel["price_filled"] = panel["price"].where(~fill_here, filled)
    panel["was_imputed"] = fill_here
    panel["state_median"] = panel.groupby(["commodity", "week"])["price_filled"].transform("median")
    return panel[["commodity", "region", "district", "market", "week", "price", "price_filled", "was_imputed",
                  "n_reports", "state_median"]]


def market_month(df: pd.DataFrame) -> pd.DataFrame:
    df = df.assign(ym=df["date"].dt.to_period("M"))
    mm = df.groupby(["commodity", "region", "district", "market", "ym"])["modal_price"].median().rename("price").reset_index()
    mm["year"], mm["month"] = mm["ym"].dt.year, mm["ym"].dt.month
    mm["state_median"] = mm.groupby(["commodity", "ym"])["price"].transform("median")
    mm["premium"] = mm["price"] / mm["state_median"]
    mm["full_year"] = mm.groupby(["commodity", "market", "year"])["price"].transform("size") >= 10
    year_mean = mm.groupby(["commodity", "market", "year"])["price"].transform("mean")
    mm["seasonal_rel"] = (mm["price"] / year_mean).where(mm["full_year"])
    mm["ym"] = mm["ym"].astype(str)
    return mm


def find_cut(row_weeks):
    row_weeks = np.sort(row_weeks)
    for cut in np.unique(row_weeks):
        train_n = np.searchsorted(row_weeks, cut - np.timedelta64(MAX_H * 7, "D"), side="left")
        test_n = len(row_weeks) - np.searchsorted(row_weeks, cut, side="left")
        if train_n / (train_n + test_n) >= 0.70:
            return pd.Timestamp(cut)
    return None


def main():
    raw = pd.read_parquet(DATA / "andhra_all_years_raw.parquet").drop(columns=["y"], errors="ignore")
    raw["Arrival_Date"] = pd.to_datetime(raw["Arrival_Date"], errors="coerce")
    raw["crop_key"] = raw["Commodity"].astype(str).map(key)
    raw["crop"] = raw["crop_key"].map(COMMODITY_TO_CROP)
    raw = raw[raw["crop"].notna() & ~raw["crop"].isin(ORIGINAL_25)].copy()
    stats = candidates(raw.rename(columns={"Arrival_Date": "date"}))
    chosen = stats.index[stats["history_ok"]].tolist()
    print(stats.sort_values("records", ascending=False).round(2).to_string())
    print("History good enough to try a model:", chosen)

    df = clean(raw[raw["crop"].isin(chosen)])
    panel_end = pd.read_parquet(DATA / "weekly_panel.parquet", columns=["week"])["week"].max()
    panel = weekly_panel(df, panel_end)
    mm = market_month(df)

    rows = []
    for crop in chosen:
        p = panel[panel["commodity"] == crop].copy()
        logp = np.log(p["price_filled"])
        target = logp.groupby(p["market"]).shift(-MAX_H) - logp
        usable = logp.notna() & target.notna()
        cut = find_cut(p.loc[usable, "week"].to_numpy())
        s = mm[(mm["commodity"] == crop) & mm["full_year"] & (mm["year"] < (cut.year if cut is not None else 2100))]
        harvest = sorted(s.groupby("month")["seasonal_rel"].median().nsmallest(3).index.tolist()) if len(s) else []
        rows.append({"commodity": crop, "cut_week": cut.date() if cut is not None else None,
                     "core_markets": p["market"].nunique(), "panel_weeks_with_price": int(p["price_filled"].notna().sum()),
                     "years": int(stats.loc[crop, "years"]), "weeks": int(stats.loc[crop, "weeks"]),
                     "weeks_since_2018": int(stats.loc[crop, "weeks_since_2018"]),
                     "storage_type": None if PRODUCE[crop][2] else "Durable",
                     "harvest_months": " ".join(str(int(m)) for m in harvest)})
    info = pd.DataFrame(rows)
    info = info[info["cut_week"].notna() & (info["core_markets"] > 0)]
    panel = panel[panel["commodity"].isin(info["commodity"])]
    mm = mm[mm["commodity"].isin(info["commodity"])]
    panel.to_parquet(DATA / "extra_weekly_panel.parquet", index=False)
    mm.to_parquet(DATA / "extra_market_month.parquet", index=False)
    info.to_csv(DATA / "extra_crops.csv", index=False)
    print(info.to_string())
    print(f"Saved extra_weekly_panel.parquet ({len(panel):,} rows), extra_market_month.parquet ({len(mm):,}), extra_crops.csv")


if __name__ == "__main__":
    main()
