"""Upload / download / list files in the private Supabase Storage bucket 'archives' through the archive-store edge function
(signed URLs; the service key never leaves Supabase). Needs SUPABASE_URL, SUPABASE_ANON_KEY and ARCHIVE_TOKEN.

  python3 pipeline/archive_store.py put  local.tar  remote/path.tar
  python3 pipeline/archive_store.py get  remote/path.tar  local.tar
  python3 pipeline/archive_store.py list remote/prefix
"""
import hashlib, json, os, sys, urllib.error, urllib.request


def _retry(f):
    def g(*a, **k):
        import time
        for attempt in range(4):
            try:
                return f(*a, **k)
            except urllib.error.HTTPError as e:
                if e.code < 500 or attempt == 3:
                    raise
            except (urllib.error.URLError, TimeoutError):
                if attempt == 3:
                    raise
            time.sleep(5 * (attempt + 1))
    return g


@_retry
def fn(action, path):
    url, key, tok = os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"], os.environ["ARCHIVE_TOKEN"]
    req = urllib.request.Request(f"{url}/functions/v1/archive-store", data=json.dumps({"action": action, "path": path}).encode(),
                                 headers={"Authorization": f"Bearer {key}", "apikey": key, "x-archive-token": tok, "Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=60))


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def put(local, remote):
    s = fn("sign_upload", remote)
    url = os.environ["SUPABASE_URL"] + "/storage/v1/object/upload/sign/archives/" + remote + "?token=" + s["token"]
    data = open(local, "rb").read()
    req = urllib.request.Request(url, data=data, method="PUT", headers={"Content-Type": "application/octet-stream", "x-upsert": "false"})
    print(urllib.request.urlopen(req, timeout=600).read().decode()[:200])


@_retry
def get(remote, local):
    s = fn("sign_download", remote)
    u = s.get("signedURL") or s.get("signedUrl")
    u = u if u.startswith("http") else os.environ["SUPABASE_URL"] + "/storage/v1" + u
    with urllib.request.urlopen(u, timeout=600) as r, open(local, "wb") as f:
        f.write(r.read())
    print(local, sha(local))


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "put":
        put(a[1], a[2]); print("local sha256", sha(a[1]))
    elif a[0] == "get":
        get(a[1], a[2])
    else:
        print(json.dumps(fn("list", a[1] if len(a) > 1 else ""), indent=1))
