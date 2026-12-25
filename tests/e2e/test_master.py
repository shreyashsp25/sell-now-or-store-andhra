"""Master data in the app (Part 3.5A): 28 districts always selectable whatever the crop, district kept when the crop
changes, Telugu search, mandi directory (reporting first, any mandi, search all of AP, favourite), price label by
district or mandi, no-local-price options (nearby, last, notify), Prices tab district picker, variety market labels,
Admin "Districts & mandis" (mocked admin session; nothing written to the real database), Telugu, 360 px layout."""
import asyncio, base64, json, re, sys, time
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
REF = "ynokxkmmuxvthlmzjtql"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
AUDIT = open(__file__.rsplit("/", 1)[0] + "/audit.js").read() if "/" in __file__ else open("audit.js").read()
SEL = "localStorage.setItem('lang','%s');localStorage.setItem('selection', JSON.stringify(%s))"

async def open_district(pg):
    await pg.locator(".pp-current", has_text=re.compile("My district|నా జిల్లా")).first.click()
    await pg.wait_for_selector(".sheet", timeout=5000)
    return pg.locator(".sheet")

async def guest(b):
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = await ctx.new_page(); errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    await pg.add_init_script("if(!localStorage.getItem('lang')){" + SEL % ("en", json.dumps({"crop": "Paddy", "place": "506"})) + "}")
    await pg.goto(URL); await pg.wait_for_selector(".pp-current", timeout=60000); await pg.wait_for_timeout(2500)
    order = await pg.locator(".inputs .pp-current .muted, .inputs .vp-current .muted").all_inner_texts()
    ok(order[:2] == ["My district", "My mandi"], f"district and mandi first: {order}")
    sh = await open_district(pg)
    n = await sh.locator(".pp-row").count()
    ok(n == 28, f"28 districts offered: {n}")
    for name in ["Markapuram", "Polavaram", "Dr. B.R. Ambedkar Konaseema", "Sri Potti Sriramulu Nellore", "Alluri Sitharama Raju"]:
        ok(await sh.locator(".pp-row", has_text=name).count() >= 1, f"{name} listed")
    await sh.locator("input[type=search]").fill("గుంటూరు"); await pg.wait_for_timeout(200)
    ok(await sh.locator(".pp-row").count() == 1 and "Guntur" in await sh.locator(".pp-row").first.inner_text(), "Telugu search finds Guntur")
    await sh.locator("input[type=search]").fill("Rampachodavaram"); await pg.wait_for_timeout(200)
    ok("Polavaram" in await sh.inner_text(), "search by headquarters town finds Polavaram")
    await sh.locator("input[type=search]").fill("")
    await sh.locator(".pp-row", has_text="Polavaram").click(); await pg.wait_for_timeout(1500)
    ok("Polavaram" in await pg.locator(".inputs").inner_text(), "Polavaram chosen")
    # change crop: district must stay; 28 still offered
    for crop in ["Mango", "Tomato", "Cotton"]:
        await pg.locator(".crop-current").click(); await pg.locator(".crop-search").fill(crop)
        await pg.get_by_role("option", name=re.compile(f"^\\W*{crop}")).first.click(); await pg.wait_for_timeout(1500)
        sel = await pg.evaluate("JSON.parse(localStorage.getItem('selection'))")
        ok(sel.get("crop") == crop and sel.get("place") == "791", f"{crop}: crop changed, district kept ({sel.get('crop')}, place {sel.get('place')})")
        ok("Polavaram" in await pg.locator(".inputs").inner_text(), f"{crop}: Polavaram still shown")
    sh = await open_district(pg); ok(await sh.locator(".pp-row").count() == 28, "still 28 districts after crop changes"); await pg.keyboard.press("Escape")
    # no local price in Polavaram for this crop -> three options
    box = pg.locator(".nolocal")
    if await box.count():
        txt = await box.inner_text()
        # with no mandi within ~100 km the last local price is shown at once (no "Last price here" button needed)
        far = "No mandi within about 100 km" in txt
        ok("Find nearby prices" in txt and ("Last price here" in txt or far) and "Tell me when a price comes" in txt, "no-local-price box offers nearby / last / notify")
        await box.get_by_role("button", name=re.compile("Find nearby")).click(); await pg.wait_for_timeout(300)
        ok(await box.locator(".near-list li").count() > 0 or "No other mandi" in await box.inner_text(), "nearby prices listed (or said none)")
        if not far: await box.get_by_role("button", name=re.compile("Last price here")).click(); await pg.wait_for_timeout(300)
        ok(re.search(r"Last .* (price|report) in|has ever been recorded|last reported", await box.inner_text()) is not None, "last price here answered")
        await box.get_by_role("button", name=re.compile("Tell me")).click(); await pg.wait_for_timeout(300)
        w = await pg.evaluate("JSON.parse(localStorage.getItem('placeWatch')||'[]')")
        ok(any(x["place"] == "791" for x in w), f"watch saved on the phone: {w}")
    else:
        ok(True, "this crop has a local price in Polavaram today (no-local box not needed)")
    issues = await pg.evaluate(AUDIT); ok(not issues, f"Today no overlap {issues}")
    # mandi picker in a busy district
    await pg.evaluate(SEL % ("en", json.dumps({"crop": "Paddy", "place": "506"}))); await pg.reload(); await pg.wait_for_selector(".pp-current", timeout=60000)
    try: await pg.wait_for_selector(".price-big .live-line", timeout=30000)
    except Exception: pass
    await pg.wait_for_timeout(1000)
    await pg.locator(".pp-current", has_text="My mandi").click(); sh = pg.locator(".sheet")
    t = await sh.inner_text()
    ok("Any mandi in my district" in t, "any-mandi option")
    ok(re.search(r"Reporting Paddy now \(\d+\)|Traded Paddy before \(\d+\)", t) is not None, f"grouped by Paddy status: {t[:200]!r}")
    rows = await sh.locator(".vp-row .vp-main b").all_inner_texts()
    ok(len(rows) >= 5 and "Guntur" in " ".join(rows), f"Guntur district mandis listed: {len(rows)}")
    await sh.locator(".vp-fav").first.click(); await pg.wait_for_timeout(200)
    ok(len(await pg.evaluate("JSON.parse(localStorage.getItem('selection')).favMarkets||[]")) == 1, "favourite mandi saved")
    issues = await pg.evaluate(AUDIT); ok(not issues, f"mandi sheet no overlap {issues}")
    await sh.get_by_role("button", name="Search all Andhra Pradesh mandis").click(); await pg.wait_for_timeout(300)
    allrows = await sh.locator(".vp-row .vp-main b").count()
    ok(allrows > 200, f"search all AP mandis: {allrows}")
    await sh.locator("input[type=search]").fill("Guntur"); await pg.wait_for_timeout(200)
    await sh.locator(".vp-row .vp-main", has_text="Guntur").first.click(); await pg.wait_for_timeout(1500)
    ok("Guntur" in await pg.locator(".pp-current", has_text="My mandi").inner_text(), "mandi chosen")
    line = await pg.locator(".price-big").inner_text()
    ok(re.search(r"Mandi price .* at Guntur", line) is not None or ("No Paddy price from Guntur mandi" in line and "Guntur district" in line) or ("No price from Guntur mandis in the last 7 days" in line and "not your district" in line and "only to compare" in line)
       or ("No price from Guntur mandis in the last 7 days" in line and "Nearest mandi with a price this week" in line and "price for advice" in line),   # one nearest-mandi line, with a tap to use it
       f"price labelled by the chosen mandi, or says the mandi has none and which district price is shown: {line[:200]!r}")
    ok("1 mandis" not in line, "no '1 mandis'")
    # Prices tab
    await pg.goto(URL.rstrip("/") + "/#/prices"); await pg.wait_for_timeout(3000)
    sh = await open_district(pg); ok(await sh.locator(".pp-row").count() == 28, "Prices tab: 28 districts"); await pg.keyboard.press("Escape")
    # Telugu
    await pg.goto(URL); await pg.wait_for_selector(".pp-current", timeout=60000)
    await pg.locator("header .lang").click(); await pg.wait_for_timeout(1000)
    if await pg.locator(".pick-more").count(): await pg.locator(".pick-more").first.click(); await pg.wait_for_timeout(300)   # a returning farmer's pickers are folded into one line
    ok("నా జిల్లా" in await pg.locator(".inputs").inner_text() and "నా మండి" in await pg.locator(".inputs").inner_text(), "Telugu labels")
    sh = await open_district(pg); ok(await sh.locator(".pp-row", has_text="పోలవరం").count() == 1, "Telugu district names")
    issues = await pg.evaluate(AUDIT); ok(not issues, f"Telugu sheet no overlap {issues}"); await pg.keyboard.press("Escape")
    issues = await pg.evaluate(AUDIT); ok(not issues, f"Telugu Today no overlap {issues}")
    await pg.screenshot(path="master_te.png", full_page=True)
    ok(not errors, f"no page errors {errors}")
    await ctx.close()

UID = "00000000-0000-4000-8000-000000000001"
def jwt():
    e = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    return f'{e({"alg": "HS256", "typ": "JWT"})}.{e({"sub": UID, "role": "authenticated", "exp": int(time.time()) + 3600})}.sig'
USER = {"id": UID, "aud": "authenticated", "role": "authenticated", "phone": "919999999999", "user_metadata": {}, "app_metadata": {}, "created_at": "2026-12-01T00:00:00Z"}
SESSION = {"access_token": jwt(), "refresh_token": "r", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "user": USER}
PROFILE = {"id": UID, "name": "Test Admin", "role": "admin", "district": "Anantapuramu", "main_crops": ["Paddy"], "created_at": "2026-12-01T00:00:00Z"}
COV = [{"lgd_code": "506", "name": "Guntur", "committees": 9, "yards": 9, "sub_yards": 0, "other_markets": 4, "reporting_latest_day": 5, "historical_only": 1,
        "committees_without_price_source": 1, "mandals": 18}]
REV = [{"id": 1, "kind": "market_name", "value": "New Yard APMC", "detail": {"district": "Guntur"}, "status": "open", "last_seen": "2026-12-18T00:00:00Z"}]
writes = []
async def handle(route):
    req = route.request; u = req.url
    j = lambda x: route.fulfill(status=200, content_type="application/json", body=json.dumps(x))
    if req.method in ("POST", "PATCH", "DELETE") and "/rest/v1/" in u and "/rpc/" not in u:
        writes.append((req.method, u.split("/rest/v1/")[1], req.post_data)); return await route.fulfill(status=201, content_type="application/json", body="[]")
    if "/auth/v1/user" in u: return await j(USER)
    if "/rest/v1/profiles" in u: return await j(PROFILE if "id=eq" in u else [PROFILE])
    if "/rest/v1/district_market_coverage" in u: return await j(COV)
    if "/rest/v1/master_review" in u: return await j(REV)
    if "/rest/v1/admin_overview" in u: return await j({})
    if "/rest/v1/rpc/" in u: return await j([])
    if "/rest/v1/" in u and "mandi_prices" not in u and "mandi_weekly" not in u and "crop_varieties" not in u: return await j([])
    return await route.continue_()

async def admin(b):
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
    await ctx.route(f"https://{REF}.supabase.co/**", handle)
    pg = await ctx.new_page(); errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    await pg.add_init_script(f"localStorage.setItem('sb-{REF}-auth-token', {json.dumps(json.dumps(SESSION))});localStorage.setItem('lang','en');")
    await pg.goto(URL); await pg.wait_for_selector(".pp-current", timeout=60000); await pg.wait_for_timeout(2500)
    ok("Ananthapuramu" in await pg.locator(".inputs").inner_text(), "profile district (26-list spelling) resolves to Ananthapuramu")
    await pg.goto(URL + "#/admin"); await pg.wait_for_timeout(2500)
    await pg.get_by_role("button", name="Districts & mandis").click(); await pg.wait_for_timeout(800)
    t = await pg.locator("main").inner_text()
    ok("Market coverage by district" in t and "Guntur" in t and "LGD 506" in t, "coverage table")
    ok("New Yard APMC" in t and "new mandi name" in t, "review queue")
    await pg.get_by_role("button", name="Done").first.click(); await pg.wait_for_timeout(400)
    pw = [w for w in writes if w[0] == "PATCH" and w[1].startswith("master_review")]
    ok(pw and json.loads(pw[-1][2])["status"] == "resolved" and "id=eq.1" in pw[-1][1], f"review saved: {pw[-1:]}")
    issues = await pg.evaluate(AUDIT); ok(not issues, f"admin master no overlap {issues}")
    ok(not errors, f"admin: no page errors {errors}")
    await ctx.close()

async def varieties(b):
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
    pg = await ctx.new_page()
    await pg.add_init_script(SEL % ("en", json.dumps({"crop": "Rice", "place": "506"})))
    await pg.goto(URL); await pg.wait_for_selector(".pp-current", timeout=60000); await pg.wait_for_timeout(4000)
    v = pg.locator(".vp-current", has_text="Variety")
    if not await v.count():
        ok(True, "Rice has no variety selector today (no catalogue loaded)"); await ctx.close(); return
    await v.click(); sh = pg.locator(".sheet")
    lab = sh.locator(".vp-labels:not(.vp-unpriced)")
    ok(await lab.count() == 1, "market classes / grades / forms are folded into one section")
    if await lab.count():
        head = await lab.locator("summary").inner_text()
        ok(re.search(r"Market classes, grades and forms \(\d+\)", head) is not None, f"section head: {head}")
        main = " | ".join(await sh.locator(".vp-row .vp-main b").all_inner_texts())
        ok("Broken Rice" not in main.split("Market classes")[0], "Broken Rice not in the main variety list")
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for part in (guest, admin, varieties):
            try: await part(b)
            except Exception as e: ok(False, f"STOPPED in {part.__name__}: {str(e).splitlines()[0]} | " + " / ".join(l.strip() for l in str(e).splitlines() if "locator(" in l or "intercepts" in l or "waiting for" in l)[:300])
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
