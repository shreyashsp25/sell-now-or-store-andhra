"""Other-state daily summaries (public.interstate_daily) in compressed private storage (owner approval 22 Dec 2026).

Layout (private bucket 'archives'): interstate_daily/v1/year=YYYY.parquet (Zstandard; every column kept: numbers as
their exact Postgres text, timestamps as ISO text) and interstate_daily/v1/MANIFEST.json (written last: a reader never
sees a half-written year). Years from two calendar years back and older are archived; recent years stay in the
database (ingestion keeps writing there; the shadow evaluation reads them).
  archive : export a year page by page, write Parquet, upload, download again, check SHA-256, read back and compare
            row count, fingerprint (sum of per-row md5 values) and column sums with the database, log "archived"
  trim    : ask the database to delete an archived year; it recomputes the fingerprint and refuses on any difference
  restore : put an archived year back into the database (existing rows are never overwritten)
  load    : used by pooled.py: archived years from the bucket (cached by SHA-256) + recent years from the database
  SUPABASE_URL=... SUPABASE_ANON_KEY=... ARCHIVE_TOKEN=... python3 pipeline/daily_store.py archive|trim|restore 2001 2002 ...
"""
import argparse, datetime as dt, hashlib, json, os, sys, tempfile, urllib.request
from decimal import Decimal
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

sys.path.insert(0, str(Path(__file__).resolve().parent))
import archive_store as A  # noqa: E402

PREFIX = "interstate_daily/v1"
CACHE = Path(__file__).resolve().parent.parent / "data" / "cache" / "interstate_daily"
COLS = ["commodity", "state", "day", "markets", "records", "modal_median", "modal_p25", "modal_p75", "min_median", "max_median", "fetched_at"]


def rpc(name, body, timeout=120):
    url, key = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_ANON_KEY"]
    req = urllib.request.Request(f"{url}/rest/v1/rpc/{name}", data=json.dumps({"p_token": os.environ["ARCHIVE_TOKEN"], **body}).encode(),
                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    for attempt in range(4):                      # transient 500 / timeouts: retry, then give up (nothing is deleted)
        try:
            body = urllib.request.urlopen(req, timeout=timeout).read().decode()
            return json.loads(body, parse_float=Decimal) if body.strip() else None
        except Exception:  # noqa: BLE001
            if attempt == 3:
                raise
            import time; time.sleep(5 * (attempt + 1))


def t(v):
    return "" if v is None else str(v)


def fingerprint(rows):
    """Same as public.interstate_daily_fp: count, sum of the first 60 bits of md5(row text), sum of modal medians."""
    fp, sm, mk = 0, Decimal(0), 0
    for r in rows:
        s = "|".join(t(x) for x in r)
        fp += int(hashlib.md5(s.encode()).hexdigest()[:15], 16)
        sm += Decimal(r[5]) if r[5] not in (None, "") else 0
        mk += int(r[3]) if r[3] not in (None, "") else 0
    return {"n": len(rows), "fp": str(fp), "sum_modal": str(sm), "sum_markets": mk}


def export_year(y):
    rows, c, s, d = [], None, None, None
    while True:
        part = rpc("interstate_daily_page", {"p_year": y, "p_c": c, "p_s": s, "p_d": d, "p_limit": 20000})
        if not part:
            break
        rows += part
        c, s, d = part[-1][0], part[-1][1], part[-1][2]
        if len(part) < 20000:
            break
    return rows


def to_table(rows):
    cols = list(zip(*rows)) if rows else [[] for _ in COLS]
    return pa.table({"commodity": pa.array(cols[0], pa.string()), "state": pa.array(cols[1], pa.string()),
                     "day": pa.array([dt.date.fromisoformat(x) for x in cols[2]], pa.date32()),
                     "markets": pa.array([None if x is None else int(x) for x in cols[3]], pa.int32()),
                     "records": pa.array([None if x is None else int(x) for x in cols[4]], pa.int32()),
                     **{COLS[i]: pa.array([None if x is None else str(x) for x in cols[i]], pa.string()) for i in range(5, 11)}})


def from_table(tbl):
    out = []
    for r in tbl.to_pylist():
        out.append([r["commodity"], r["state"], r["day"].isoformat(), r["markets"], r["records"]] + [r[c] for c in COLS[5:]])
    return out


def archive(years, delta=False):
    m = latest_manifest()
    with tempfile.TemporaryDirectory() as d:
        for y in years:
            db = rpc("interstate_daily_fp", {"p_year": y})
            rows = export_year(y)
            fp = fingerprint(rows)
            if fp["n"] != int(db["n"]) or fp["fp"] != str(db["fp"]) or Decimal(fp["sum_modal"]) != Decimal(str(db["sum_modal"])):
                raise RuntimeError(f"{y}: export differs from the database {fp} vs {db}")
            if not rows:
                continue
            stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S")
            f = Path(d) / (f"year={y}.delta_{stamp}.parquet" if delta else f"year={y}.parquet")
            pq.write_table(to_table(rows), f, compression="zstd")
            remote = f"{PREFIX}/{f.name}"
            try:
                A.put(str(f), remote)
            except Exception as e:  # noqa: BLE001  the file exists already: it must then be byte-identical (checked below)
                print(f"{remote}: {str(e)[:80]}")
            back = Path(d) / f"back_{y}.parquet"
            A.get(remote, str(back))
            if A.sha(back) != A.sha(f):
                raise RuntimeError(f"{y}: archive file differs from the export (SHA-256)")
            fb = fingerprint(from_table(pq.read_table(back)))
            if fb != fp:
                raise RuntimeError(f"{y}: Parquet read-back differs {fb} vs {fp}")
            ent = {"path": remote, "sha256": A.sha(f), "bytes": f.stat().st_size, **fp, "archived_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")}
            if delta:      # rows written to an already archived year later (new groups' history): newer copy wins
                m.setdefault("deltas", {}).setdefault(str(y), []).append(ent)
            else:
                m["years"][str(y)] = ent
            rpc("interstate_daily_log", {"p_year": y, "p_action": "archived", "p_n": fp["n"], "p_fp": fp["fp"], "p_sum": str(db["sum_modal"]),
                                         "p_path": remote, "p_detail": json.dumps({"sha256": A.sha(f), "bytes": f.stat().st_size})})
            print(f"{y}: {fp['n']} rows archived and verified ({f.stat().st_size / 1e6:.2f} MB)")
            # files are never overwritten (x-upsert false): a new manifest after every year; readers take the newest
            mp = Path(d) / f"MANIFEST_{y}.json"
            mp.write_text(json.dumps(m, indent=1))
            A.put(str(mp), f"{PREFIX}/manifests/MANIFEST_{dt.datetime.now(dt.timezone.utc):%Y%m%dT%H%M%S}_{y}.json")
    return m


def latest_manifest():
    lst = A.fn("list", f"{PREFIX}/manifests")
    items = lst if isinstance(lst, list) else lst.get("data", [])
    names = sorted(x["name"] for x in items if x.get("name", "").startswith("MANIFEST_"))
    if not names:
        return {"version": 1, "years": {}}
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "m.json"
        A.get(f"{PREFIX}/manifests/{names[-1]}", str(p))
        return json.loads(p.read_text())


def trim(years):
    m = latest_manifest()
    for y in years:
        e = (m.get("deltas", {}).get(str(y)) or [None])[-1] or m["years"].get(str(y))
        if not e:
            print(f"{y}: not archived, kept"); continue
        db = rpc("interstate_daily_fp", {"p_year": y})
        r = rpc("interstate_daily_trim", {"p_year": y, "p_n": e["n"], "p_fp": e["fp"], "p_sum": str(db["sum_modal"])})
        print(f"{y}: {r}")


def read_years(m, years=None):
    """Archived years as rows (downloaded once per SHA-256 into the local cache)."""
    CACHE.mkdir(parents=True, exist_ok=True)
    keyed = {}
    for y, base in sorted(m["years"].items()):
        if years and int(y) not in years:
            continue
        for e in [base] + m.get("deltas", {}).get(y, []):          # base first, then deltas in time order
            f = CACHE / f"{Path(e['path']).stem}.{e['sha256'][:12]}.parquet"
            if not f.exists() or A.sha(f) != e["sha256"]:
                A.get(e["path"], str(f))
                if A.sha(f) != e["sha256"]:
                    raise RuntimeError(f"{y}: downloaded file does not match the manifest")
            for r in from_table(pq.read_table(f)):
                keyed[(r[0], r[1], r[2])] = r
    return list(keyed.values())


def restore(years):
    m = latest_manifest()
    for y in years:
        rows = read_years(m, {y})
        k = 0
        for i in range(0, len(rows), 5000):
            k += int(rpc("interstate_daily_restore", {"p_rows": rows[i:i + 5000]}))
        rpc("interstate_daily_log", {"p_year": y, "p_action": "restored", "p_n": k, "p_fp": None, "p_sum": None, "p_path": None, "p_detail": "restore"})
        print(f"{y}: {k} rows put back")


def auto():
    """Daily (interstate workflow): years two calendar years back and older -> archive (first time) or a delta
    (rows that arrived later), verify, then trim. Any failure raises before the trim of that year."""
    m = latest_manifest()
    last = dt.date.today().year - 2
    for y in range(2001, last + 1):
        n = int(rpc("interstate_daily_fp", {"p_year": y})["n"])
        if n == 0:
            continue
        archive([y], delta=str(y) in m["years"])
        trim([y])
        m = latest_manifest()


def load_series():
    """(commodity, state, day, markets, modal_median) for every archived year; None when the archive can't be read."""
    if not os.environ.get("ARCHIVE_TOKEN"):
        return None, set()
    m = latest_manifest()
    rows = read_years(m)
    # incomplete groups (pages still to download, or partly archived) are never training data
    url, key = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_ANON_KEY"]
    req = urllib.request.Request(f"{url}/rest/v1/rpc/interstate_incomplete_groups", data=b"{}",
                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    skip = {tuple(x) for x in json.loads(urllib.request.urlopen(req, timeout=60).read().decode())}
    return [[r[0], r[1], r[2], r[3], float(r[5]) if r[5] not in (None, "") else None] for r in rows if (r[0], r[1]) not in skip], \
        {int(y) for y in m["years"]}


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("action", choices=["archive", "trim", "restore", "status", "auto"]); a.add_argument("years", nargs="*", type=int)
    args = a.parse_args()
    if args.action == "archive":
        archive(args.years)
    elif args.action == "trim":
        trim(args.years)
    elif args.action == "auto":
        auto()
    elif args.action == "restore":
        restore(args.years)
    else:
        print(json.dumps({y: {k: v for k, v in e.items() if k in ("n", "bytes", "archived_at")} for y, e in latest_manifest()["years"].items()}, indent=1))
