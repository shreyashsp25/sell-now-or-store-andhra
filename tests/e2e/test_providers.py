"""Part 3.5B database checks through the public API (anon key, like the app): one-request snapshot equals the paged
count, discovery levels, history summary loaded, providers listed, private data not readable."""
import json, os, re, sys, urllib.request
env = dict(l.strip().split("=", 1) for l in open(os.path.join(os.path.dirname(__file__), "../../web/.env.local")) if "=" in l)
URL, KEY = env["VITE_SUPABASE_URL"].rstrip("/"), env["VITE_SUPABASE_ANON_KEY"]
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
def req(path, body=None, headers=None):
    h = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json", **(headers or {})}
    r = urllib.request.Request(URL + path, data=json.dumps(body).encode() if body is not None else None, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=60) as f: return f.status, json.load(f), dict(f.headers)
    except urllib.error.HTTPError as e: return e.code, None, {}
# 1. crop_quotes(Paddy, 45) = every eligible row (compare with an exact count of the clean view)
s, q, _ = req("/rest/v1/rpc/crop_quotes", {"p_crop": "Paddy", "p_days": 45})
s2, _, h = req("/rest/v1/mandi_prices_clean?select=arrival_date&crop=eq.Paddy&modal_price=gte.100&arrival_date=gte." +
               # the database's current_date is UTC; use the same day here (a local date differs around midnight IST)
               (__import__("datetime").datetime.now(__import__("datetime").timezone.utc).date() - __import__("datetime").timedelta(days=45)).isoformat(),
               headers={"Prefer": "count=exact", "Range": "0-0"})
total = int(h.get("Content-Range", "*/0").split("/")[-1]) if h else -1
ok(s == 200 and isinstance(q, list) and len(q) > 1000, f"crop_quotes returns more than 1,000 rows in one request: {len(q) if q else q}")
ok(len(q) == total, f"crop_quotes = exact count of eligible rows ({len(q)} vs {total})")
ok(len({tuple(x[:5]) for x in q}) == len(q), "no row repeated (date, market, district, variety, grade)")
# 2. discovery levels
s, d, _ = req("/rest/v1/rpc/price_discovery", {"p_crop": "Rice", "p_variety_key": "bpt5204", "p_lgd": "520", "p_market_id": None})
ok(s == 200 and d and d.get("best") in "ABCDEFGHI", f"discovery answers with a level: {d and d.get('best')}")
lv = [x["level"] for x in d["quotes"]]
ok(all(x["source"] for x in d["quotes"]) and all(x.get("date") for x in d["quotes"]), "every quote has a source and a date")
ok(all((x["scope"] == "all_varieties") == (x["level"] == "H") for x in d["quotes"]), "only level H is 'all varieties'")
s, d2, _ = req("/rest/v1/rpc/price_discovery", {"p_crop": "Rice", "p_variety_key": "basmati-370", "p_lgd": "506", "p_market_id": None})
f = [x for x in d2["quotes"] if x["level"] == "F"]
ok(f and f[0]["source"] == "agmarknet_archive" and f[0]["window"] == "older", f"historical variety -> level F from the archive, marked old: {f[:1]}")
s, d3, _ = req("/rest/v1/rpc/price_discovery", {"p_crop": "Rice", "p_variety_key": "no-such-variety", "p_lgd": "506", "p_market_id": None})
ok(d3["best"] == "I" and not [x for x in d3["quotes"] if x["level"] != "H"], "unknown variety -> I (insufficient), never another variety's price")
# 3. history summary loaded completely
s, _, h = req("/rest/v1/price_history_summary?select=commodity", headers={"Prefer": "count=exact", "Range": "0-0"})
ok(h.get("Content-Range", "").endswith("/12045"), f"archive summary rows = 12,045: {h.get('Content-Range')}")
s, _, h = req("/rest/v1/price_history_summary?select=variety&crop=eq.Rice", headers={"Prefer": "count=exact", "Range": "0-0"})
ok(h.get("Content-Range", "").endswith("/596"), f"Rice summary rows = 596: {h.get('Content-Range')}")
# 4. providers and catalogue public; private things not
s, p, _ = req("/rest/v1/price_providers?select=id,status")
ok(s == 200 and len(p) >= 20 and any(x["id"] == "agmarknet_datagov" and x["status"] == "operational" for x in p), f"provider registry readable: {len(p or [])}")
for t in ["price_revisions", "ingestion_jobs", "ingestion_log"]:
    s, rows, _ = req(f"/rest/v1/{t}?select=*&limit=1")
    ok(s in (401, 403, 404) or rows == [], f"{t} not readable without admin ({s}, {rows})")
s, rows, _ = req("/rest/v1/market_locations?select=*&status=neq.verified&limit=1")
ok(rows in ([], None), "unverified location candidates hidden from the public")
s, _, _ = req("/rest/v1/rpc/refresh_status", {})
ok(s in (401, 403, 404), f"coverage refresh not callable from the API ({s})")
s, _, _ = req("/rest/v1/rpc/admin_retry_failed", {})
ok(s != 200, f"admin retry refused for anon ({s})")
print("SUMMARY", sum(o for o, _ in res), "of", len(res))
