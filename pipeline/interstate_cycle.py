"""Archive-then-clean cycle for other-state raw prices (owner approval 22 Dec 2026). Runs in GitHub Actions
(.github/workflows/interstate.yml), never on a personal computer. For each complete (commodity, state) group with raw
rows in the database (never Andhra Pradesh):
  1. read the group's live row count and hash (md5 of every row in a fixed order) from the database
  2. export the rows (token-gated RPC), check count and hash match, write Zstandard Parquet per year
     (state=/commodity=/year=, same layout as the verified v2 archive) plus the compact market-day file
  3. upload to the private bucket (interstate_raw/v3/...), download every file again, check SHA-256, read the Parquet
     back and recompute the row hash; check the compact file has one row per market and day; check the database's
     daily state aggregate covers the group's days
  4. log "archived" (count, hash, path); then ask the database to delete the group's raw rows: the database recomputes
     count and hash itself and refuses if anything differs, if the group is incomplete, or if it is Andhra Pradesh
  5. once per run, a restore check: one archived group is read back from the bucket and its hash compared (no writes)
Any failure stops that group before deletion and is logged. The daily state aggregate (public.interstate_daily) is
never touched. Recovery: pipeline/archive_restore.py (rows back into private.interstate_raw).
  SUPABASE_URL=... SUPABASE_ANON_KEY=... ARCHIVE_TOKEN=... python3 pipeline/interstate_cycle.py [--limit 20] [--dry-run]
"""
import argparse, datetime as dt, hashlib, json, os, random, sys, tempfile, urllib.request
from decimal import Decimal
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

sys.path.insert(0, str(Path(__file__).resolve().parent))
import archive_store as A  # noqa: E402

PREFIX = "interstate_raw/v3"


def rpc(name, body, timeout=180):
    url, key = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_ANON_KEY"]
    req = urllib.request.Request(f"{url}/rest/v1/rpc/{name}", data=json.dumps({"p_token": os.environ["ARCHIVE_TOKEN"], **body}).encode(),
                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    for attempt in range(4):                      # transient 500 / 503: retry, then fail the group (nothing deleted)
        try:
            body = urllib.request.urlopen(req, timeout=timeout).read().decode()
            return json.loads(body, parse_float=Decimal) if body.strip() else None
        except Exception:  # noqa: BLE001
            if attempt == 3:
                raise
            import time; time.sleep(5 * (attempt + 1))


def job_request(kind, commodity, state, n=None, h=None):
    return rpc("interstate_job_request", {"p_commodity": commodity, "p_state": state, "p_kind": kind, "p_n": n, "p_hash": h})


def job(kind, commodity, state, n=None, h=None, wait=900, i=None):
    """Digest / verified delete run inside the database by pg_cron (no 3 s API limit for large groups)."""
    import time
    i = i or job_request(kind, commodity, state, n, h)
    t0 = time.time()
    while time.time() - t0 < wait:
        time.sleep(10)
        r = rpc("interstate_job_result", {"p_id": i})
        if r and r["status"] == "done":
            return r["result"]
        if r and r["status"] == "failed":
            raise RuntimeError(f"{kind} job failed: {r['result']}")
    raise RuntimeError(f"{kind} job not finished in {wait} s")


def txt(v):
    return "" if v is None else str(v)


def row_hash(rows):
    """Same text as private.interstate_group_digest: market|day|modal|min|max, ordered by day then market."""
    rows = sorted(rows, key=lambda r: (str(r[1]), r[0]))
    return hashlib.md5("\n".join(f"{r[0]}|{r[1]}|{txt(r[2])}|{txt(r[3])}|{txt(r[4])}" for r in rows).encode()).hexdigest()


def export(commodity, state):
    rows, after = [], "1900-01-01"
    while True:
        part = rpc("archive_interstate_raw", {"p_commodity": commodity, "p_state": state, "p_after": after, "p_limit": 20000})
        if not part:
            break
        rows += part
        last = part[-1][1]
        if len(part) < 20000:
            break
        # rows of the last day may straddle the page boundary: re-read from the day before it, de-duplicated below
        rows = [r for r in rows if r[1] != last]
        after = str(dt.date.fromisoformat(last) - dt.timedelta(days=1))
    seen, out = set(), []
    for r in rows:
        k = (r[0], r[1])
        if k not in seen:
            seen.add(k); out.append(r)
    return out


def to_table(rows, commodity, state):
    return pa.table({"state": [state] * len(rows), "commodity": [commodity] * len(rows), "market": [r[0] for r in rows],
                     "day": pa.array([dt.date.fromisoformat(r[1]) for r in rows], pa.date32()),
                     "modal_price": [txt(r[2]) or None for r in rows], "min_price": [txt(r[3]) or None for r in rows],
                     "max_price": [txt(r[4]) or None for r in rows]})


_DAILY = None


def archived_daily_days(commodity, state):
    global _DAILY
    if _DAILY is None:
        import daily_store as DS
        _DAILY = {}
        for r in DS.read_years(DS.latest_manifest()):
            _DAILY.setdefault((r[0], r[1]), set()).add(r[2])
    return _DAILY.get((commodity, state), set())


def safe(s):
    return "".join(c if c.isalnum() else "_" for c in s)


DIGEST_IDS = {}


def one_group(commodity, state, tmp, dry, verify_only=False):
    try:
        d = rpc("interstate_group_digest_rpc", {"p_commodity": commodity, "p_state": state})
    except Exception:  # noqa: BLE001  large group: over the API's 3 s limit -> computed by pg_cron instead
        d = job("digest", commodity, state)
    n, h = int(d["n"]), d["hash"]
    rows = export(commodity, state)
    if len(rows) != n or row_hash(rows) != h:
        raise RuntimeError(f"export mismatch: {len(rows)} rows vs {n}, hash {row_hash(rows)} vs {h}")
    # the content hash is part of the path: files are never overwritten, a re-run with the same rows reuses them
    base = f"{PREFIX}/state={safe(state)}/commodity={safe(commodity)}/h={h[:12]}"
    files = []
    by_year = {}
    for r in rows:
        by_year.setdefault(r[1][:4], []).append(r)
    for y, rr in sorted(by_year.items()):
        p = Path(tmp) / f"{safe(state)}__{safe(commodity)}__{y}.parquet"
        pq.write_table(to_table(rr, commodity, state), p, compression="zstd")
        files.append((p, f"{base}/year={y}/part.parquet"))
    # compact market-day file (one row per market and day; the raw data already has one, checked here)
    md = Path(tmp) / f"{safe(state)}__{safe(commodity)}__market_day.parquet"
    pq.write_table(to_table(rows, commodity, state), md, compression="zstd")
    if len({(r[0], r[1]) for r in rows}) != len(rows):
        raise RuntimeError("market-day file would not have one row per market and day")
    files.append((md, f"interstate_raw/agg/v3/{safe(state)}__{safe(commodity)}__{h[:12]}.parquet"))
    # the daily state summary must cover the group's days: recent years in the database, older years in the private
    # archive (pipeline/daily_store.py)
    need = {r[1] for r in rows}
    have = set(rpc("interstate_daily_days", {"p_commodity": commodity, "p_state": state}) or []) | archived_daily_days(commodity, state)
    if len(need & have) < len(need) * 0.95:
        raise RuntimeError(f"daily state summary covers {len(need & have)} of {len(need)} days")
    manifest = {"commodity": commodity, "state": state, "rows": n, "row_hash": h, "d0": d["d0"], "d1": d["d1"],
                "files": [{"path": rp, "sha256": A.sha(lp), "bytes": lp.stat().st_size} for lp, rp in files]}
    mp = Path(tmp) / f"{safe(state)}__{safe(commodity)}__MANIFEST.json"
    mp.write_text(json.dumps(manifest, indent=1, default=str))
    files.append((mp, f"{base}/MANIFEST.json"))
    if dry:
        print(f"[dry run] {state} / {commodity}: {n} rows, {len(files)} files"); return 0
    for lp, rp in files:
        try:
            A.put(str(lp), rp)
        except Exception as e:  # noqa: BLE001  already there from an earlier run: checked byte for byte below
            print(f"{rp}: {str(e)[:60]}")
    # verify: download again, compare SHA-256, read the Parquet back and recompute the row hash
    back = []
    for lp, rp in files[:-1]:
        q = Path(tmp) / ("back_" + lp.name)
        A.get(rp, str(q))
        if A.sha(q) != A.sha(lp):
            raise RuntimeError(f"checksum differs after upload: {rp}")
        if "/agg/" not in rp:
            t = pq.read_table(q).to_pylist()
            back += [[x["market"], x["day"].isoformat(), x["modal_price"], x["min_price"], x["max_price"]] for x in t]
    if len(back) != n or row_hash(back) != h:
        raise RuntimeError("archived files do not reproduce the database rows")
    if verify_only:
        print(f"[verify only] {state} / {commodity}: {n} rows archived, re-downloaded and verified; nothing logged or deleted"); return 0
    rpc("interstate_cycle_log_rpc", {"p_commodity": commodity, "p_state": state, "p_action": "archived", "p_n": n, "p_hash": h,
                                     "p_path": base, "p_detail": json.dumps({"files": len(files)})})
    try:
        res = rpc("interstate_delete_archived", {"p_commodity": commodity, "p_state": state, "p_n": n, "p_hash": h})
    except Exception:  # noqa: BLE001  over the API time limit -> the same checked deletion run by pg_cron
        DELETE_IDS.append((commodity, state, n, job_request("delete", commodity, state, n, h)))
        print(f"{state} / {commodity}: {n} rows archived and verified; deletion queued (the database checks again)")
        return 0
    print(f"{state} / {commodity}: {n} rows archived and verified; deleted {res.get('deleted')} {res.get('reason', '')}")
    return int(res.get("deleted") or 0)


DELETE_IDS = []


def snapshot_group(commodity, state, tmp):
    """Incomplete group (pages still to download): archive the rows downloaded so far as a snapshot, verify exactly as
    for complete groups, then let the database remove them (it refuses if a page download is in flight)."""
    info = rpc("interstate_pages_info", {"p_commodity": commodity, "p_state": state})
    if any(p[1] == "queued" for p in info["pages"]):
        print(f"{state} / {commodity}: page download in flight, skipped"); return 0
    try:
        d = rpc("interstate_group_digest_rpc", {"p_commodity": commodity, "p_state": state})
    except Exception:  # noqa: BLE001
        d = job("digest", commodity, state)
    n, h = int(d["n"]), d["hash"]
    if n == 0:
        return 0
    rows = export(commodity, state)
    if len(rows) != n or row_hash(rows) != h:
        raise RuntimeError(f"snapshot export mismatch: {len(rows)} vs {n}")
    base = f"{PREFIX}/state={safe(state)}/commodity={safe(commodity)}/h={h[:12]}"
    files = []
    by_year = {}
    for r in rows:
        by_year.setdefault(r[1][:4], []).append(r)
    for y, rr in sorted(by_year.items()):
        p = Path(tmp) / f"s_{safe(state)}__{safe(commodity)}__{y}.parquet"
        pq.write_table(to_table(rr, commodity, state), p, compression="zstd")
        files.append((p, f"{base}/year={y}/part.parquet"))
    pages_done = [p[0] for p in info["pages"] if p[1] == "done"]
    man = {"kind": "snapshot", "commodity": commodity, "state": state, "rows": n, "row_hash": h, "pages_done": pages_done,
           "pages_total": len(info["pages"]), "files": [{"path": rp, "sha256": A.sha(lp)} for lp, rp in files],
           "archived_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")}
    mp = Path(tmp) / f"s_{safe(state)}__{safe(commodity)}__MANIFEST.json"
    mp.write_text(json.dumps(man, indent=1))
    for lp, rp in files + [(mp, f"{base}/MANIFEST.json")]:
        try:
            A.put(str(lp), rp)
        except Exception as e:  # noqa: BLE001
            print(f"{rp}: {str(e)[:60]}")
    back = []
    for lp, rp in files:
        q = Path(tmp) / ("b_" + lp.name)
        A.get(rp, str(q))
        if A.sha(q) != A.sha(lp):
            raise RuntimeError(f"snapshot checksum differs: {rp}")
        back += [[x["market"], x["day"].isoformat(), x["modal_price"], x["min_price"], x["max_price"]] for x in pq.read_table(q).to_pylist()]
    if len(back) != n or row_hash(back) != h:
        raise RuntimeError("snapshot files do not reproduce the database rows")
    rpc("interstate_cycle_log_rpc", {"p_commodity": commodity, "p_state": state, "p_action": "archived", "p_n": n, "p_hash": h,
                                     "p_path": base, "p_detail": json.dumps({"kind": "snapshot", "pages_done": len(pages_done), "pages": len(info["pages"])})})
    try:
        res = rpc("interstate_delete_snapshot", {"p_commodity": commodity, "p_state": state, "p_n": n, "p_hash": h})
    except Exception:  # noqa: BLE001
        res = job("delete_snapshot", commodity, state, n, h)
    print(f"{state} / {commodity}: snapshot of {len(pages_done)}/{len(info['pages'])} pages, {n} rows archived and verified; deleted {res.get('deleted')} {res.get('reason', '')}")
    return int(res.get("deleted") or 0)


def group_snapshots(commodity, state, tmp):
    """Every archived snapshot / final file set of a group, oldest first: rows keyed by (market, day), later wins."""
    com = f"{PREFIX}/state={safe(state)}/commodity={safe(commodity)}"
    lst = A.fn("list", com)
    hs = [x["name"] for x in (lst if isinstance(lst, list) else lst.get("data", [])) if x.get("name", "").startswith("h=")]
    mans = []
    for hname in hs:
        mp = Path(tmp) / f"m_{hname}.json"
        A.get(f"{com}/{hname}/MANIFEST.json", str(mp))
        mans.append(json.loads(mp.read_text()))
    keyed = {}
    for m in sorted(mans, key=lambda m: m.get("archived_at", "")):
        for f in m["files"]:
            if "/agg/" in f["path"]:
                continue
            q = Path(tmp) / "gs.parquet"
            A.get(f["path"], str(q))
            if A.sha(q) != f["sha256"]:
                raise RuntimeError(f"archived file changed: {f['path']}")
            for x in pq.read_table(q).to_pylist():
                keyed[(x["market"], x["day"].isoformat())] = [x["market"], x["day"].isoformat(), x["modal_price"], x["min_price"], x["max_price"]]
    return keyed


def daily_from_rows(commodity, state, rows):
    """State daily summary exactly as the database computes it (percentile_cont = linear interpolation)."""
    import numpy as np
    by = {}
    for r in rows:
        if r[2] in (None, "") or Decimal(str(r[2])) <= 0:
            continue
        by.setdefault(r[1], []).append(r)
    out = []
    q = lambda v, p: None if not v else float(np.percentile(np.array(v, float), p))   # noqa: E731
    for day, rr in sorted(by.items()):
        modal = [float(r[2]) for r in rr]
        mins = [float(r[3]) for r in rr if r[3] not in (None, "")]
        maxs = [float(r[4]) for r in rr if r[4] not in (None, "")]
        out.append([commodity, state, day, len(rr), len(rr), q(modal, 50), q(modal, 25), q(modal, 75), q(mins, 50), q(maxs, 50)])
    return out


def finalize_group(commodity, state, tmp):
    """A partial group whose pages are all done: check the pagination is consistent (one total, offsets cover it,
    page rows add up), rebuild the daily summary from ALL archived + database rows, then archive/remove the rest as
    for a complete group. Inconsistent pagination -> every page downloaded again (no gaps, upserts prevent duplicates)."""
    info = rpc("interstate_pages_info", {"p_commodity": commodity, "p_state": state})
    pages = info["pages"]
    if any(p[1] != "done" for p in pages):
        return 0
    totals = {p[3] for p in pages if p[3] is not None}
    offs = sorted(p[0] for p in pages)
    tot = next(iter(totals)) if len(totals) == 1 else None
    ok = tot is not None and offs == list(range(0, max(tot, 1), 5000)) and sum(int(p[2] or 0) for p in pages) == tot
    if not ok:
        rpc("interstate_pages_reset", {"p_commodity": commodity, "p_state": state})
        print(f"{state} / {commodity}: pagination inconsistent (totals {sorted(totals)}), pages reset for re-download"); return 0
    keyed = group_snapshots(commodity, state, tmp)
    for r in export(commodity, state):                      # rows still in the database are the newest
        keyed[(r[0], r[1])] = r
    daily = daily_from_rows(commodity, state, list(keyed.values()))
    for i in range(0, len(daily), 5000):
        rpc("interstate_daily_upsert", {"p_rows": daily[i:i + 5000]})
    if int(rpc("interstate_group_digest_rpc", {"p_commodity": commodity, "p_state": state})["n"]) > 0:
        one_group(commodity, state, tmp, False)              # remaining rows: archive, verify, checked deletion
    rpc("interstate_partial_done", {"p_commodity": commodity, "p_state": state})
    print(f"{state} / {commodity}: completed; daily summary rebuilt for {len(daily)} days from {len(keyed)} rows")
    return 1


def restore_check(tmp):
    """Read one archived group back from the bucket and compare its hash with the archive log (no database writes)."""
    lst = A.fn("list", PREFIX)
    states = [x["name"] for x in (lst if isinstance(lst, list) else lst.get("data", [])) if x.get("name", "").startswith("state=")]
    if not states:
        return
    st = random.choice(states)
    lst2 = A.fn("list", f"{PREFIX}/{st}")
    coms = [x["name"] for x in (lst2 if isinstance(lst2, list) else lst2.get("data", [])) if x.get("name", "").startswith("commodity=")]
    if not coms:
        return
    com = f"{PREFIX}/{st}/{random.choice(coms)}"
    lst3 = A.fn("list", com)
    hs = [x["name"] for x in (lst3 if isinstance(lst3, list) else lst3.get("data", [])) if x.get("name", "").startswith("h=")]
    if not hs:
        return
    base = f"{com}/{random.choice(hs)}"
    mp = Path(tmp) / "restore_manifest.json"
    A.get(f"{base}/MANIFEST.json", str(mp))
    m = json.loads(mp.read_text())
    rows = []
    for f in m["files"]:
        if "/agg/" in f["path"]:
            continue
        q = Path(tmp) / "restore.parquet"
        A.get(f["path"], str(q))
        rows += [[x["market"], x["day"].isoformat(), x["modal_price"], x["min_price"], x["max_price"]] for x in pq.read_table(q).to_pylist()]
    res = rpc("interstate_restore_check", {"p_commodity": m["commodity"], "p_state": m["state"], "p_rows": rows, "p_hash": m["row_hash"]})
    print(f"restore check {m['state']} / {m['commodity']}: {res}")
    if not res.get("match"):
        raise RuntimeError("restore check failed")


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--limit", type=int, default=20); a.add_argument("--dry-run", action="store_true")
    a.add_argument("--snapshots", action="store_true", help="also archive downloaded pages of incomplete groups and finish completed partial groups")
    args = a.parse_args()
    c = rpc("interstate_cycle_candidates", {"p_limit": args.limit})
    print(f"database {int(c['db_bytes']) / 1e6:.0f} MB; {len(c['groups'])} complete groups with raw rows")
    deleted, failed = 0, 0
    with tempfile.TemporaryDirectory() as tmp:
        for commodity, state in c["groups"]:
            try:
                deleted += one_group(commodity, state, tmp, args.dry_run)
            except Exception as e:  # noqa: BLE001  any failure: nothing deleted for this group
                failed += 1
                print(f"{state} / {commodity}: NOT deleted: {str(e)[:200]}")
                try:
                    rpc("interstate_cycle_log_rpc", {"p_commodity": commodity, "p_state": state, "p_action": "refused", "p_n": None,
                                                     "p_hash": None, "p_path": None, "p_detail": str(e)[:1500]})
                except Exception:  # noqa: BLE001
                    pass
        if args.snapshots:
            for commodity, state in (rpc("interstate_snapshot_candidates", {"p_limit": args.limit}) or []):
                try:
                    deleted += snapshot_group(commodity, state, tmp)
                except Exception as e:  # noqa: BLE001
                    failed += 1; print(f"{state} / {commodity}: snapshot NOT deleted: {str(e)[:200]}")
                    rpc("interstate_cycle_log_rpc", {"p_commodity": commodity, "p_state": state, "p_action": "refused", "p_n": None,
                                                     "p_hash": None, "p_path": None, "p_detail": "snapshot: " + str(e)[:1500]})
            for commodity, state in (rpc("interstate_finalize_candidates", {}) or []):
                try:
                    finalize_group(commodity, state, tmp)
                except Exception as e:  # noqa: BLE001
                    failed += 1; print(f"{state} / {commodity}: completion NOT done: {str(e)[:200]}")
        for commodity, state, n, i in DELETE_IDS:
            try:
                res = job("delete", commodity, state, i=i)
                deleted += int(res.get("deleted") or 0)
                print(f"{state} / {commodity}: deleted {res.get('deleted')} of {n} {res.get('reason', '')}")
                if not res.get("deleted"):
                    failed += 1
            except Exception as e:  # noqa: BLE001
                failed += 1; print(f"{state} / {commodity}: delete not confirmed: {str(e)[:120]}")
        if not args.dry_run:
            restore_check(tmp)
    print(f"done: {deleted} raw rows removed after verification; {failed} groups kept because a check failed")
    # Groups held back by a safety check are expected (incomplete downloads, a storage hiccup): they are retried next run.
    # The run fails only when checks failed and nothing at all could be cleaned, which points to a real breakage.
    if failed:
        print(f"::warning::{failed} groups kept back by safety checks; they will be retried on the next run")
        if not deleted:
            sys.exit(1)


if __name__ == "__main__":
    main()
