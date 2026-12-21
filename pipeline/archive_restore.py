"""Recovery: put archived other-state raw rows back into the database from the Parquet archive.

  ARCHIVE_TOKEN=... SUPABASE_URL=... SUPABASE_ANON_KEY=... python3 pipeline/archive_restore.py <archive dir> "<commodity>" "<state>" [--real]

Without --real the rows go to private.interstate_raw_restore_test (a dry run). Insert-only and idempotent (existing rows
are left alone). Uses the token-gated RPC public.archive_restore_rows; the token never leaves the operator's machine.
"""
import json, os, sys, urllib.request
from pathlib import Path
import pyarrow.parquet as pq


def rpc(name, body):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"]
    req = urllib.request.Request(f"{url}/rest/v1/rpc/{name}", data=json.dumps(body).encode(),
                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=300))


def main(root, commodity, state, real):
    m = json.load(open(Path(root) / "MANIFEST.json"))
    p = next(x for x in m["pairs"] if x["commodity"] == commodity and x["state"] == state)
    rows = []
    for f in p["files"]:
        t = pq.read_table(Path(root) / f["path"]).to_pydict()
        rows += [[mk, d.isoformat(), None if mo is None else str(mo), None if mn is None else str(mn), None if mx is None else str(mx)]
                 for mk, d, mo, mn, mx in zip(t["market"], t["day"], t["modal_price"], t["min_price"], t["max_price"])]
    done = 0
    for i in range(0, len(rows), 5000):
        done += rpc("archive_restore_rows", {"p_token": os.environ["ARCHIVE_TOKEN"], "p_commodity": commodity, "p_state": state,
                                            "p_rows": rows[i:i + 5000], "p_test": not real})
    print(f"{commodity} | {state}: {len(rows)} archived rows, {done} inserted into {'interstate_raw' if real else 'interstate_raw_restore_test'}")


if __name__ == "__main__":
    a = sys.argv[1:]
    main(a[0], a[1], a[2], "--real" in a)
