"""Archive summary for the database: one row per (commodity, variety, grade, district, market) of the Andhra Agmarknet
archive (2001 - 20 Apr 2026): observations, weeks, first/last date and the LAST quote (min / max / modal, Rs per quintal).

Why: 3.5A loaded this summary through SQL files; the second file was never applied, so only 6,000 of the rows reached
the database (no Rice at all). Now the build publishes the summary as JSON with the app, and the database pulls it
itself every week (private.queue_archive_import -> private.ingest_archive_summary). No manual SQL, nothing truncated:
the import checks that the number of rows it stored equals the number in the file.

Run:  python pipeline/history_export.py   ->  web/public/data/archive_summary.json
"""
import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from produce import COMMODITY_TO_CROP, key  # noqa: E402

RAW = ROOT / "data" / "andhra_all_years_raw.parquet"
OUT = ROOT / "web" / "public" / "data" / "archive_summary.json"


def build() -> dict:
    r = pd.read_parquet(RAW)
    r = r[r["Modal_Price"] > 0].copy()
    for c in ("Variety", "Grade", "District", "Market", "Commodity"):
        r[c] = r[c].fillna("").astype(str).str.strip()
    r["date"] = pd.to_datetime(r["Arrival_Date"])
    r["week"] = r["date"].dt.to_period("W").dt.start_time
    k = ["Commodity", "Variety", "Grade", "District", "Market"]
    r = r.sort_values("date")
    g = r.groupby(k)
    agg = g.agg(n=("Modal_Price", "size"), weeks=("week", "nunique"), first=("date", "min"), last=("date", "max")).reset_index()
    last = g.tail(1).set_index(k)[["Min_Price", "Max_Price", "Modal_Price", "Commodity_Code"]]
    agg = agg.join(last, on=k)
    num = lambda v: None if pd.isna(v) else float(v)  # noqa: E731
    rows = [[c, v, gr, d, m, COMMODITY_TO_CROP.get(key(c)), int(n), int(w), f.strftime("%Y-%m-%d"), l.strftime("%Y-%m-%d"),
             num(mn), num(mx), num(md), int(cc) if not pd.isna(cc) else None]
            for c, v, gr, d, m, n, w, f, l, mn, mx, md, cc in agg[k + ["n", "weeks", "first", "last", "Min_Price", "Max_Price", "Modal_Price", "Commodity_Code"]].itertuples(index=False)]
    return {"source": "Agmarknet (data.gov.in variety-wise daily prices), Andhra Pradesh archive",
            "unit": "Rs/quintal", "from": r["date"].min().strftime("%Y-%m-%d"), "to": r["date"].max().strftime("%Y-%m-%d"),
            "observations": int(len(r)),
            "columns": ["commodity", "variety", "grade", "district", "market", "crop", "n_obs", "n_weeks", "first_date",
                        "last_date", "last_min", "last_max", "last_modal", "commodity_code"],
            "count": len(rows), "rows": rows}


if __name__ == "__main__":
    out = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"{out['count']} summary rows ({out['observations']} observations, {out['from']} .. {out['to']}) -> {OUT}")
