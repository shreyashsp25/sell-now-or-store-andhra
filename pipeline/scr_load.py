"""Combine parsed AP Season and Crop Reports (pipeline/scr_parse.py output, one JSON per crop year) into one load file.

Publication dates: the 2023-24 and 2024-25 reports were first posted on 8 Jan 2025 and 5 May 2026 (HTTP Last-Modified,
checked when they were new). Every older report on des.ap.gov.in was re-uploaded on 3 Jul 2024 (or 17 Mar 2025), so its
first publication date is unknown: availability is then estimated as crop-year start (1 June) + 24 months, which is
later than the longest delay seen in the dated reports (23 months). The note says so. Values are never back-dated.
Rows for crops the app does not price (fodder, timber, flowers without markets, report subtotals) stay in the private
archive only, to keep the database small.
  python3 pipeline/scr_load.py /path/n2010.json ... --out ap_scr_history.json --audit SCR_VALIDATION_AUDIT.csv
"""
import argparse, collections, json, re, sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from produce import PRODUCE  # noqa: E402

DATED = {2023: "2025-01-08T06:05:56+00:00", 2024: "2026-05-05T06:25:09+00:00"}
EXTRA = {"Rice", "Sugarcane", "Cotton Lint", "Mesta"}          # kept apart from Paddy / Jaggery / Cotton (kapas)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+"); ap.add_argument("--out", required=True); ap.add_argument("--audit")
    ap.add_argument("--load", action="store_true", help="load each year into the database (token-gated RPC scr_load_year)")
    a = ap.parse_args()
    obs, audit = [], collections.Counter()
    for f in a.files:
        rows = json.load(open(f))
        for r in rows:
            y = int(r[5][:4])
            audit[(y, r[10], re.sub(r"\(.*", "", r[11]))] += 1
            if r[2] not in PRODUCE and r[2] not in EXTRA:
                continue
            pub = DATED.get(y) or f"{y + 2}-06-01T00:00:00+00:00"
            note = (f"page {r[12]}; check {r[11]}" + ("" if y in DATED else "; publication date estimated (report re-posted 2024)"))
            obs.append(r[:11] + [pub, note])
    by_year = collections.Counter(int(o[5][:4]) for o in obs)
    json.dump({"published_at": date.today().isoformat(), "observations": [o[:11] for o in obs],
               "meta": [[o[1], o[2], o[3], o[5], o[11], o[12]] for o in obs],
               "sources": [{"id": "ap_scr", "ok": True, "rows": len(obs), "calls": 0}]}, open(a.out, "w"), separators=(",", ":"))
    print(f"{len(obs)} rows for app crops; by year {dict(sorted(by_year.items()))}")
    if a.load:   # upload each year to the private bucket, then queue the database load (pg_cron loads it)
        import os, tempfile, urllib.request
        import archive_store as A
        url, key = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_ANON_KEY"]
        def rpc(name, body):
            req = urllib.request.Request(f"{url}/rest/v1/rpc/{name}", data=json.dumps({"p_token": os.environ["ARCHIVE_TOKEN"], **body}).encode(),
                                         headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
            return urllib.request.urlopen(req, timeout=60).read().decode()
        with tempfile.TemporaryDirectory() as t:
            for y in sorted(by_year):
                rows = [o[:11] for o in obs if int(o[5][:4]) == y]
                f = Path(t) / f"scr_{y}.json"
                f.write_text(json.dumps({"published_at": date.today().isoformat(), "observations": rows,
                                         "sources": [{"id": "ap_scr", "ok": True, "rows": len(rows), "calls": 0}]}, separators=(",", ":")))
                remote = f"production/scr_v4/scr_{y}.json"
                try:
                    A.put(str(f), remote)
                except Exception as e:  # noqa: BLE001  already uploaded (x-upsert false)
                    print(f"{remote}: {str(e)[:60]}")
                s_ = A.fn("sign_download", remote); u = s_.get("signedURL") or s_.get("signedUrl")
                u = u if u.startswith("http") else url + "/storage/v1" + u
                rpc("scr_queue_year", {"p_year": y, "p_url": u, "p_published": DATED.get(y) or f"{y + 2}-06-01T00:00:00+00:00", "p_estimated": y not in DATED})
                print(f"queued {y}: {len(rows)} rows")
    if a.audit:
        with open(a.audit, "w") as fh:
            fh.write("crop_year,status,check,values\n")
            for (y, st, ck), n in sorted(audit.items()):
                fh.write(f"{y}-{(y + 1) % 100:02d},{st},{ck},{n}\n")


if __name__ == "__main__":
    main()
