"""Archive private.interstate_raw (other-state per-market daily prices) as Zstandard-compressed Parquet.

Partitioned state=<state>/commodity=<commodity>/year=<yyyy>/part.parquet (Hive style; months inside each year file,
sorted by day, market). Reads through the token-gated RPC public.archive_interstate_raw (token in ARCHIVE_TOKEN, never
committed). Writes MANIFEST.json with per (commodity, state) counts, markets, date range, column sums and SHA-256 per file.

  ARCHIVE_TOKEN=... SUPABASE_URL=... SUPABASE_ANON_KEY=... python3 pipeline/archive_interstate.py --out /path/archive
  python3 pipeline/archive_interstate.py --out /path/archive --verify      # re-read every file, compare with the DB manifest
"""
import argparse, hashlib, json, os, re, sys, time, urllib.request
from datetime import date, datetime, timezone
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

SCHEMA = pa.schema([("source_id", pa.string()), ("source_resource", pa.string()), ("state", pa.string()),
                    ("commodity", pa.string()), ("market", pa.string()), ("day", pa.date32()),
                    ("modal_price", pa.decimal128(12, 2)), ("min_price", pa.decimal128(12, 2)), ("max_price", pa.decimal128(12, 2)),
                    ("price_unit", pa.string())])
RESOURCE = "35985678-0d79-46b4-9ed6-6f13308a1d24"   # data.gov.in variety-wise daily mandi prices (Agmarknet)


def rpc(name, body, tries=5):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"]
    for i in range(tries):
        try:
            req = urllib.request.Request(f"{url}/rest/v1/rpc/{name}", data=json.dumps(body).encode(),
                                         headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
            return json.load(urllib.request.urlopen(req, timeout=300))
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            print(f"  retry {name}: {str(e)[:80]}", flush=True); time.sleep(5 * (i + 1))


def safe(s):
    return re.sub(r"[^A-Za-z0-9._-]+", "_", s).strip("_")


def dec(v):
    from decimal import Decimal
    return None if v is None else Decimal(str(v)).quantize(Decimal("0.01"))


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def export(out, token, only=None):
    man = rpc("archive_interstate_manifest", {"p_token": token}) or []
    print(f"{len(man)} commodity-state pairs in the database", flush=True)
    result = {"created": datetime.now(timezone.utc).isoformat(timespec="seconds"), "source_table": "private.interstate_raw",
              "source_resource": RESOURCE, "compression": "zstd", "pairs": []}
    prog = out / "progress.jsonl"                     # resumable: one line per finished (commodity, state)
    done = {}
    if prog.exists():
        for line in prog.read_text().splitlines():
            e = json.loads(line); done[(e["commodity"], e["state"])] = e
    for com, st, n, markets, d0, d1, s_modal, s_min, s_max in sorted(man, key=lambda r: (r[1], r[0])):
        if only and com not in only:
            continue
        prev = done.get((com, st))
        if prev and prev["db"]["n"] == n and prev["archived"]["n"] == n:
            result["pairs"].append(prev); continue
        rows, after = [], "1900-01-01"
        while True:
            chunk = rpc("archive_interstate_raw", {"p_token": token, "p_commodity": com, "p_state": st, "p_after": after, "p_limit": 50000})
            if not chunk:
                break
            rows += chunk
            last = chunk[-1][1]
            if len(chunk) < 50000:
                break
            # next page starts after the last full day (re-read that day to avoid splitting it)
            rows = [r for r in rows if r[1] < last]
            after = (date.fromisoformat(last).toordinal() - 1)
            after = date.fromordinal(after).isoformat()
        rows = sorted({(r[0], r[1]): r for r in rows}.values(), key=lambda r: (r[1], r[0]))
        files = []
        by_year = {}
        for r in rows:
            by_year.setdefault(r[1][:4], []).append(r)
        for yr, rs in sorted(by_year.items()):
            d = out / f"state={safe(st)}" / f"commodity={safe(com)}" / f"year={yr}"
            d.mkdir(parents=True, exist_ok=True)
            t = pa.table({"source_id": ["agmarknet_datagov"] * len(rs), "source_resource": [RESOURCE] * len(rs),
                          "state": [st] * len(rs), "commodity": [com] * len(rs), "market": [r[0] for r in rs],
                          "day": [date.fromisoformat(r[1]) for r in rs], "modal_price": [dec(r[2]) for r in rs],
                          "min_price": [dec(r[3]) for r in rs], "max_price": [dec(r[4]) for r in rs],
                          "price_unit": ["Rs/quintal"] * len(rs)}, schema=SCHEMA)
            p = d / "part.parquet"
            pq.write_table(t, p, compression="zstd", compression_level=9)
            files.append({"path": str(p.relative_to(out)), "rows": len(rs), "sha256": sha(p), "bytes": p.stat().st_size})
        got = {"n": len(rows), "markets": len({r[0] for r in rows}), "d0": rows[0][1] if rows else None, "d1": rows[-1][1] if rows else None}
        entry = {"commodity": com, "state": st, "db": {"n": n, "markets": markets, "d0": d0, "d1": d1,
                 "sum_modal": float(s_modal or 0), "sum_min": float(s_min or 0), "sum_max": float(s_max or 0)},
                 "archived": got, "files": files}
        result["pairs"].append(entry)
        with prog.open("a") as f:
            f.write(json.dumps(entry) + "\n")
        flag = "OK" if got["n"] == n and got["markets"] == markets else "MISMATCH"
        print(f"{flag} {st} | {com}: db {n:,} archived {got['n']:,} files {len(files)}", flush=True)
    (out / "MANIFEST.json").write_text(json.dumps(result, indent=1))
    return result


def verify(out, token):
    m = json.loads((out / "MANIFEST.json").read_text())
    live = {(r[0], r[1]): r for r in (rpc("archive_interstate_manifest", {"p_token": token}) or [])}
    bad = 0; total = 0; reread = 0
    for p in m["pairs"]:
        rows = []
        for f in p["files"]:
            fp = out / f["path"]
            if sha(fp) != f["sha256"]:
                print("CHECKSUM FAIL", f["path"]); bad += 1
            t = pq.read_table(fp)
            assert t.schema.names == SCHEMA.names, t.schema.names
            rows.append(t)
        t = pa.concat_tables(rows) if rows else None
        n = t.num_rows if t is not None else 0
        reread += n
        s_modal = float(sum(x for x in t.column("modal_price").to_pylist() if x is not None)) if n else 0.0
        db = live.get((p["commodity"], p["state"]))
        ok = (n == p["db"]["n"] and abs(s_modal - p["db"]["sum_modal"]) < 0.5
              and (t is None or len(set(t.column("market").to_pylist())) == p["db"]["markets"]))
        # the live table may have grown since export (downloads continue): archived rows must not exceed it
        if db is not None and n > db[2]:
            ok = False
        total += p["db"]["n"]
        if not ok:
            bad += 1; print("VERIFY FAIL", p["state"], p["commodity"], n, p["db"]["n"])
    print(f"verify: {len(m['pairs'])} pairs, {reread:,} rows re-read of {total:,} in manifest, failures {bad}")
    return bad == 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--verify", action="store_true")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    tok = os.environ.get("ARCHIVE_TOKEN") or sys.exit("ARCHIVE_TOKEN missing")
    if a.verify:
        sys.exit(0 if verify(out, tok) else 1)
    export(out, tok, set(a.only.split(",")) if a.only else None)
