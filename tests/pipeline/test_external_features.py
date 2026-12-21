"""Prompt 3 feature-pipeline tests with isolated fixtures (no network, no database). Run: python3 tests/pipeline/test_external_features.py"""
import sys
from pathlib import Path
import numpy as np
import pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))
import external_features as X  # noqa: E402

res = []
def ok(c, m): res.append(bool(c)); print(("PASS " if c else "FAIL ") + m)

def obs(rows):
    return pd.DataFrame(rows, columns=["source_id", "indicator", "commodity", "geo", "period", "obs_date", "value", "unit"])

E = {"calendar": pd.DataFrame(columns=["day", "name", "kind"]), "events": pd.DataFrame(columns=["published_at", "event_type", "status", "verification", "commodities"]),
     "policy": pd.DataFrame(columns=["commodity", "measure", "new_value", "unit", "announced", "effective", "expiry", "status"]),
     "weather": pd.DataFrame(columns=["geo", "day", "is_forecast", "tmax", "tmin", "rain", "rh", "et0", "soil_moist"])}

# percentage change: formula and zero / missing denominators
ok(X.pct(120, 100) == 20.0, "pct(120, 100) = 20%")
ok(X.pct(5, 0) is None, "pct with a zero denominator is undefined (None), not infinite or 0")
ok(X.pct(None, 3) is None and X.pct(3, None) is None, "pct with missing values is None")
s = X.pct_series(pd.Series([1.0, 2.0]), pd.Series([0.0, np.nan]))
ok(s.isna().all(), "pct_series: zero and missing denominators give NaN")

# monthly export growth of 20% (Comtrade-like), lag respected, missing month not zero
d = pd.date_range("2024-01-01", "2025-06-01", freq="MS")
vals = [100.0 * (1.2 if m == pd.Timestamp("2025-03-01") else 1.0) for m in d]
rows = [["comtrade_india", "trade_x_value_usd_hs070310", "Onion", "IN", "M", m.date(), v, "USD"] for m, v in zip(d, vals) if m != pd.Timestamp("2024-07-01")]
data = {**E, "obs": obs(rows)}
dates = pd.date_range("2024-01-01", "2025-12-31", freq="D")
f = X.build(["Onion"], dates, data).set_index("date")
lag = X.LAG[("comtrade_india", "M")]
before = f.loc[pd.Timestamp("2025-03-01") + pd.Timedelta(days=lag - 1), "trade_exp_value_usd_v"]
after = f.loc[pd.Timestamp("2025-03-01") + pd.Timedelta(days=lag), "trade_exp_value_usd_v"]
ok(before == 100.0 and after == 120.0, f"March value enters only {lag} days after the month starts (no look-ahead): {before} -> {after}")
ok(abs(f.loc[pd.Timestamp("2025-03-01") + pd.Timedelta(days=lag), "trade_exp_value_usd_mom"] - 20.0) < 1e-9, "monthly export growth = 20%")
jul = f.loc[pd.Timestamp("2024-07-01") + pd.Timedelta(days=lag), "trade_exp_value_usd_v"]
ok(jul == 100.0, "missing July 2024 is not read as 0 (as-of keeps the last real value, growth for the gap is undefined)")
aug_mom = f.loc[pd.Timestamp("2024-08-01") + pd.Timedelta(days=lag), "trade_exp_value_usd_mom"]
ok(pd.isna(aug_mom), "growth across the missing month is undefined, not computed against 0")

# international price: higher / lower, INR conversion uses FX as of the same date
rows = [["worldbank_pink", "wb_price", "Cotton", "world", "M", m.date(), 2.0 if m < pd.Timestamp("2025-05-01") else 2.2, "USD/kg"] for m in d]
rows += [["frankfurter_ecb", "fx_inr_per_usd", "", "world", "D", day.date(), 90.0, "INR/USD"] for day in pd.date_range("2024-01-01", "2025-12-31")]
f = X.build(["Cotton"], dates, {**E, "obs": obs(rows)}).set_index("date")
t = pd.Timestamp("2025-05-01") + pd.Timedelta(days=X.LAG[("worldbank_pink", "M")])
ok(abs(f.loc[t, "intl_price_usd_chg_1m"] - 10.0) < 1e-9, "international cotton price +10% month on month detected")
ok(abs(f.loc[t, "intl_price_inr"] - 2.2 * 90.0) < 1e-9, "INR price = USD price x USD/INR on the same date")
ok(pd.isna(f.loc[pd.Timestamp("2024-01-15"), "intl_price_usd"]), "no price before the first value is available (Jan 2024 value not known on 15 Jan)")

# diesel / crude up: change feature computed, no imposed price move
rows = [["fred", "crude_brent_usd_bbl", "", "world", "D", day.date(), 80.0 if day < pd.Timestamp("2025-06-01") else 96.0, "USD/bbl"] for day in pd.date_range("2025-01-01", "2025-12-31")]
f = X.build(["Tomato"], pd.date_range("2025-03-01", "2025-12-31"), {**E, "obs": obs(rows)}).set_index("date")
ok(f.loc[pd.Timestamp("2025-06-15"), "brent"] == 96.0 and f.loc[pd.Timestamp("2025-06-15"), "brent_chg_30d"] > 0, "crude price rise visible as a feature (level + 30-day change)")
ok("price" not in " ".join(c for c in f.columns if c.startswith("brent")), "feature pipeline outputs features only (no price adjustment column)")

# production higher / lower yields and an unexpected revision (AP annual + USDA)
rows = []
for y, prod, area in ((2010, 100, 50), (2011, 110, 50), (2012, 90, 50), (2013, 100, 50), (2014, 130, 50), (2015, 70, 50)):
    rows += [["apy_datagov", "production_kharif", "Rice", "D:Guntur", "A", pd.Timestamp(f"{y}-01-01").date(), prod, "t"],
             ["apy_datagov", "area_ha_kharif", "Rice", "D:Guntur", "A", pd.Timestamp(f"{y}-01-01").date(), area, "ha"]]
rows += [["usda_psd", "psd_production", "Rice", "IN", "MY", pd.Timestamp(f"{y}-01-01").date(), v, "1000 MT"] for y, v in ((2013, 100), (2014, 106))]
f = X.build(["Paddy"], pd.date_range("2012-01-01", "2018-12-31"), {**E, "obs": obs(rows)}).set_index("date")
t14 = pd.Timestamp("2014-01-01") + pd.Timedelta(days=X.LAG[("apy_datagov", "A")])
ok(abs(f.loc[t14, "ap_yield_yoy"] - 30.0) < 1e-9, "higher yield: +30% year on year (2014)")
t15 = pd.Timestamp("2015-01-01") + pd.Timedelta(days=X.LAG[("apy_datagov", "A")])
ok(f.loc[t15, "ap_yield_yoy"] < 0, "lower yield: 2015 negative year on year")
ok(pd.isna(f.loc[t14 - pd.Timedelta(days=1), "ap_yield_yoy"]) or f.loc[t14 - pd.Timedelta(days=1), "ap_yield_yoy"] != 30.0, "2014 yield not known before its publication lag")
ok(abs(f.loc[pd.Timestamp("2015-01-01") + pd.Timedelta(days=365), "psd_production_IN_yoy"] - 6.0) < 1e-9, "India production +6% (USDA) with marketing-year lag")

# AP Season and Crop Report: season-specific growth and deviation, known only from the real publication date,
# flagged rows (failed parser checks) never used
def scr(ind, y, v, pub, st="valid"):
    return ["ap_scr", ind, "Paddy", "AP", "A", pd.Timestamp(f"{y}-06-01").date(), v, "t", pub, st]
cols = ["source_id", "indicator", "commodity", "geo", "period", "obs_date", "value", "unit", "published_at", "status"]
o = pd.DataFrame([scr("scr_production_kharif", 2023, 100.0, "2025-01-08T06:05:56+00:00"), scr("scr_production_kharif_avg5", 2023, 80.0, "2025-01-08T06:05:56+00:00"),
                  scr("scr_production_kharif", 2024, 125.0, "2026-05-05T06:25:09+00:00"), scr("scr_production_kharif_avg5", 2024, 100.0, "2026-05-05T06:25:09+00:00"),
                  scr("scr_production_rabi", 2024, 999.0, "2026-05-05T06:25:09+00:00", "flagged")], columns=cols)
f = X.build(["Paddy"], pd.date_range("2024-06-01", "2026-12-31"), {**E, "obs": o}).set_index("date")
ok(pd.isna(f.loc[pd.Timestamp("2025-01-07"), "scr_prod_kharif"]) and f.loc[pd.Timestamp("2025-01-08"), "scr_prod_kharif"] == 100.0,
   "SCR 2023-24 kharif production enters on its publication date (8 Jan 2025), not at the crop year")
ok(f.loc[pd.Timestamp("2026-05-04"), "scr_prod_kharif"] == 100.0 and f.loc[pd.Timestamp("2026-05-05"), "scr_prod_kharif"] == 125.0,
   "SCR 2024-25 value replaces it only from 5 May 2026")
ok(abs(f.loc[pd.Timestamp("2026-06-01"), "scr_prod_kharif_yoy"] - 25.0) < 1e-9, "season-specific production growth +25%")
ok(abs(f.loc[pd.Timestamp("2025-02-01"), "scr_prod_kharif_dev5"] - 25.0) < 1e-9, "deviation from the report's 5-year average +25%")
ok("scr_prod_rabi" not in f.columns, "flagged SCR rows (failed column-sum check) are not used")
ok(pd.isna(f.loc[pd.Timestamp("2025-02-01"), "scr_prod_kharif_yoy"]), "no growth without the previous report year (not computed against 0)")

# policy: tariff 10% -> 15% (as structured record), expired policy switches off
pol = pd.DataFrame([{"commodity": "Wheat", "measure": "import_tariff", "new_value": 15.0, "unit": "%", "announced": "2025-02-01", "effective": "2025-03-01", "expiry": "2025-09-30", "status": "active"}])
f = X.build(["Wheat"], pd.date_range("2025-01-01", "2025-12-31"), {**E, "obs": obs([]), "policy": pol}).set_index("date")
ok(f.loc[pd.Timestamp("2025-04-01"), "pol_import_tariff_value"] == 15.0, "tariff 15% active after its effective date")
ok(f.loc[pd.Timestamp("2025-02-15"), "pol_import_tariff_active"] == 0, "announced but not yet effective: not active")
ok(f.loc[pd.Timestamp("2025-10-15"), "pol_import_tariff_active"] == 0, "expired policy is no longer active")
ok(pd.isna(f.loc[pd.Timestamp("2025-01-15"), "pol_import_tariff_days_since_change"]), "nothing known before the announcement")

# heavy rainfall: weather observed day d is known on d+1; anomaly uses earlier years only
days = pd.date_range("2016-01-01", "2025-12-31")
w = pd.DataFrame({"geo": "D:Guntur", "day": days, "is_forecast": False, "tmax": 32.0, "tmin": 22.0, "rain": 1.0, "rh": 70.0, "et0": 4.0, "soil_moist": 0.3})
w.loc[w.day == pd.Timestamp("2025-10-10"), "rain"] = 150.0
f = X.build(["Tomato"], pd.date_range("2025-10-01", "2025-10-31"), {**E, "obs": obs([]), "weather": w}).set_index("date")
ok(f.loc[pd.Timestamp("2025-10-10"), "wx_ap_rain7"] < 20 and f.loc[pd.Timestamp("2025-10-11"), "wx_ap_rain7"] > 150, "heavy rain on 10 Oct appears in features from 11 Oct (no same-day look-ahead)")
ok(f.loc[pd.Timestamp("2025-10-12"), "wx_ap_rain30_anom"] > 100, "rainfall anomaly vs earlier-year climatology is large and positive")

# reservoir decline / procurement change: not available as data -> no feature columns invented
ok(not any(c.startswith("reservoir") or c.startswith("procure") for c in f.columns), "no reservoir/procurement features without real data (nothing fabricated)")

# duplicate news (same story twice) counted once by the database dedupe; rumours excluded from counts
ev = pd.DataFrame([{"published_at": "2025-05-01T10:00:00Z", "event_type": "export_ban", "status": "announced", "verification": "official", "commodities": ["Onion"]},
                   {"published_at": "2025-05-02T10:00:00Z", "event_type": "export_ban", "status": "rumour", "verification": "unverified", "commodities": ["Onion"]},
                   {"published_at": "2025-05-03T10:00:00Z", "event_type": "import_duty", "status": "reported", "verification": "unverified", "commodities": ["Onion"]},
                   {"published_at": "2025-03-01T10:00:00Z", "event_type": "export_policy", "status": "announced", "verification": "official", "commodities": ["Wheat"]}])
f = X.build(["Onion"], pd.date_range("2025-02-01", "2025-05-31"), {**E, "obs": obs([]), "events": ev}).set_index("date")
ok(f.loc[pd.Timestamp("2025-05-10"), "news_trade_30d"] == 1, "rumours and unverified news are not counted as trade events")
ok("news_supply_30d" not in f.columns and "news_policy_30d" not in f.columns, "no supply/policy news column when no verified event of that kind exists (no constant zeros)")
ok(f.loc[pd.Timestamp("2025-04-30"), "news_trade_30d"] == 0, "event not counted before it was published")
ok(pd.isna(f.loc[pd.Timestamp("2025-02-15"), "news_trade_30d"]), "before the event feed existed (and its first 30 days) the count is missing, not 0")

# missing external information: everything empty still builds (all NaN), registry reports zero coverage
f = X.build(["Mango"], pd.date_range("2025-01-01", "2025-01-31"), {**E, "obs": obs([])})
reg = X.feature_registry(f)
ok(len(f) == 31 and all(r["rows_with_value"] == 0 for r in reg if r["group"] != "calendar"), "missing external data -> empty features, zero coverage reported")

print(f"SUMMARY {sum(res)} of {len(res)}")
sys.exit(0 if all(res) else 1)
