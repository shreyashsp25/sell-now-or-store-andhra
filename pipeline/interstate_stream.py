"""Low-storage interstate pipeline (Prompt 4): build training aggregates from the private Parquet archive without
loading raw rows into the production database.

Input : the verified archive (private bucket interstate_raw/v2/archive tar, or an extracted folder), Hive partitions
        state=/commodity=/year=, one row per market x day (Agmarknet via data.gov.in; no variety or quality columns,
        none are invented).
Output: (Zstandard Parquet, written to --out and optionally uploaded to the private bucket under interstate_raw/agg/)
  market_day.parquet : state, commodity, market, day, modal / min / max price (median of duplicates), rows   <- keeps
                       market-level information for future mandi models
  state_day.parquet  : state, commodity, day, median modal price over markets, markets reporting
  CHECKPOINT.json    : partitions done (resumable: a rerun skips them), row counts, SHA-256 of outputs
Processing streams one partition (state x commodity x year) at a time with pyarrow (already a dependency): memory
stays small, nothing is written to Postgres, duplicates (same market and day) are collapsed with a median and counted.
  python3 pipeline/interstate_stream.py --archive /path/interstate_raw_v2 --out /path/agg [--upload]
"""
import argparse, hashlib, json, os, sys, time
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.parquet as pq


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def run(archive, out, upload=False):
    out.mkdir(parents=True, exist_ok=True)
    ck_path = out / "CHECKPOINT.json"
    ck = json.loads(ck_path.read_text()) if ck_path.exists() else {"done": {}, "parts": []}
    parts = sorted(p for p in archive.rglob("*.parquet"))
    t0 = time.time()
    md_dir, sd_dir = out / "market_day_parts", out / "state_day_parts"
    md_dir.mkdir(exist_ok=True); sd_dir.mkdir(exist_ok=True)
    for i, p in enumerate(parts):
        rel = str(p.relative_to(archive))
        if rel in ck["done"]:
            continue
        t = pq.read_table(p)
        names = {kv.split("=")[0]: kv.split("=")[1] for kv in p.relative_to(archive).parts[:-1]}
        if "state" not in t.column_names:
            t = t.append_column("state", pa.array([names["state"].replace("_", " ")] * len(t)))
        if "commodity" not in t.column_names:
            t = t.append_column("commodity", pa.array([names["commodity"].replace("_", " ")] * len(t)))
        for c in ("modal_price", "min_price", "max_price"):
            t = t.set_column(t.column_names.index(c), c, pc.cast(t[c], pa.float64()))
        g = t.group_by(["state", "commodity", "market", "day"]).aggregate(
            [("modal_price", "approximate_median"), ("min_price", "approximate_median"), ("max_price", "approximate_median"), ("modal_price", "count")])
        g = g.rename_columns(["state", "commodity", "market", "day", "modal_price", "min_price", "max_price", "rows"])
        s = g.group_by(["state", "commodity", "day"]).aggregate([("modal_price", "approximate_median"), ("market", "count_distinct")])
        s = s.rename_columns(["state", "commodity", "day", "modal_median", "markets"])
        stem = rel.replace("/", "__").replace(".parquet", "")
        pq.write_table(g, md_dir / f"{stem}.parquet", compression="zstd")
        pq.write_table(s, sd_dir / f"{stem}.parquet", compression="zstd")
        ck["done"][rel] = {"raw_rows": len(t), "market_days": len(g), "state_days": len(s)}
        if i % 200 == 0:
            ck_path.write_text(json.dumps(ck))
            print(f"{i + 1}/{len(parts)} partitions, {time.time() - t0:.0f}s", flush=True)
    ck_path.write_text(json.dumps(ck))
    # one file each (streamed concatenation of the partition outputs)
    for name, d in (("market_day", md_dir), ("state_day", sd_dir)):
        tbl = ds.dataset(str(d), format="parquet").to_table()
        pq.write_table(tbl, out / f"{name}.parquet", compression="zstd")
        ck[name] = {"rows": tbl.num_rows, "sha256": sha(out / f"{name}.parquet"), "bytes": (out / f"{name}.parquet").stat().st_size}
    raw = sum(v["raw_rows"] for v in ck["done"].values())
    ck["raw_rows"] = raw
    ck_path.write_text(json.dumps(ck, indent=1))
    print(f"raw rows {raw:,} -> market-days {ck['market_day']['rows']:,}, state-days {ck['state_day']['rows']:,}; "
          f"{ck['market_day']['bytes'] / 1e6:.1f} MB + {ck['state_day']['bytes'] / 1e6:.1f} MB; {time.time() - t0:.0f}s")
    if upload:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import archive_store as A
        for f in ("market_day.parquet", "state_day.parquet", "CHECKPOINT.json"):
            A.put(str(out / f), f"interstate_raw/agg/{f}")
    return ck


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--archive", required=True); a.add_argument("--out", required=True); a.add_argument("--upload", action="store_true")
    args = a.parse_args()
    run(Path(args.archive), Path(args.out), args.upload)
