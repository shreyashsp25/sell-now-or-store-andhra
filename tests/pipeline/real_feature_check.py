"""Real-data feature check (Prompt 3): database observations + the daily-build bundle -> time-aware features for a few crops.
Prints representative values and verifies the availability rule on real series. Run with SUPABASE_URL / SUPABASE_ANON_KEY and
an external.json from pipeline/external.py:  python3 tests/pipeline/real_feature_check.py /tmp/ext/external.json"""
import json, os, sys
from pathlib import Path
import pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))
import external_features as X  # noqa: E402

data = X.load(os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"])
if len(sys.argv) > 1 and Path(sys.argv[1]).exists():
    ext = json.load(open(sys.argv[1]))
    cols = ["source_id", "indicator", "commodity", "geo", "period", "obs_date", "value", "unit", "vo", "uo", "status"]
    extra = pd.DataFrame(ext["observations"], columns=cols)[["source_id", "indicator", "commodity", "geo", "period", "obs_date", "value", "unit", "status"]]
    data["obs"] = pd.concat([data["obs"], extra], ignore_index=True) if len(data["obs"]) else extra
    data["calendar"] = pd.DataFrame(ext["calendar"], columns=["day", "name", "kind", "region", "source"])[["day", "name", "kind"]]
o = data["obs"]
print("observations by source:", o.groupby("source_id").size().to_dict())
print("weather rows (observed):", len(data["weather"]), " events:", len(data["events"]))
crops = ["Wheat", "Paddy", "Cotton", "Onion", "Dry Chillies", "Groundnut"]
dates = pd.date_range("2018-01-01", pd.Timestamp.today().normalize(), freq="W-MON")
f = X.build(crops, dates, data)
reg = X.feature_registry(f)
live = [r for r in reg if r["rows_with_value"] > 0]
print(f"features: {len(reg)} defined, {len(live)} with real values for {len(crops)} crops")
for g in sorted({r['group'] for r in live}):
    names = [r["name"] for r in live if r["group"] == g]
    print(f"  {g}: {len(names)}  e.g. {names[:4]}")
last = f[f.date == f.date.max()].set_index("crop")
show = [c for c in ["intl_price_usd", "intl_price_usd_chg_1m", "intl_price_inr", "psd_production_IN", "psd_production_IN_yoy", "psd_ending_stocks_IN",
                    "trade_exp_value_usd_v", "trade_exp_value_usd_yoy", "trade_imp_qty_kg_v", "wb_urea_usd_t", "wb_urea_usd_t_chg_12m", "fx_usd_inr",
                    "fao_food_price_index", "days_to_sankranti", "wx_ap_rain30_anom"] if c in last.columns]
print(last[show].round(2).T.to_string())
# availability check on real series: the newest World Bank month must not appear before obs_date + lag
pk = o[(o.source_id == "worldbank_pink") & (o.indicator == "wb_price") & (o.commodity == "Wheat")]
if len(pk):
    newest = pd.to_datetime(pk.obs_date).max(); lag = X.LAG[("worldbank_pink", "M")]
    day_before = newest + pd.Timedelta(days=lag - 1); day_of = newest + pd.Timedelta(days=lag)
    fb = X.build(["Wheat"], pd.DatetimeIndex([day_before, day_of]), data).set_index("date")
    v_new = float(pk[pd.to_datetime(pk.obs_date) == newest].value.iloc[0])
    print(f"Wheat World Bank {newest.date()} = {v_new}: on {day_before.date()} feature = {fb.loc[day_before, 'intl_price_usd']}, on {day_of.date()} = {fb.loc[day_of, 'intl_price_usd']}",
          "PASS" if fb.loc[day_of, "intl_price_usd"] == v_new and fb.loc[day_before, "intl_price_usd"] != v_new else "FAIL")
ps = o[(o.source_id == "usda_psd") & (o.indicator == "psd_production") & (o.commodity == "Wheat") & (o.geo == "IN")]
if len(ps):
    my = pd.to_datetime(ps.obs_date).max()
    fb = X.build(["Wheat"], pd.DatetimeIndex([pd.Timestamp.today().normalize()]), data)
    print(f"USDA India wheat newest marketing year {my.year}: available from {(my + pd.Timedelta(days=365)).date()} -> feature today uses MY",
          int(pd.to_datetime(ps.obs_date)[ps.value == fb['psd_production_IN'].iloc[0]].max().year) if fb['psd_production_IN'].notna().iloc[0] else None)
