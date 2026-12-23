"""Verification of the measurement system (18 Dec 2026): every control in the unit sheet, keyboard, console errors and
failed requests, six viewport widths x two languages (layout audit + touch targets), failure scenarios (rules API down,
slow, invalid JSON, empty; whole backend unreachable; offline after load), calculator controls, and - with a mocked
admin session, nothing written to the real database - Admin > Units and the package-size report form."""
import asyncio, base64, json, re, sys, time
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
REF = "ynokxkmmuxvthlmzjtql"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
num = lambda s: float(re.sub(r"[^0-9.]", "", s.replace(",", "")) or 0)
AUDIT = open(__file__.rsplit("/", 1)[0] + "/audit.js").read() if "/" in __file__ else open("audit.js").read()
PADDY = "if(!localStorage.getItem('lang')){localStorage.setItem('lang','%s');localStorage.setItem('selection', JSON.stringify({crop:'%s', district:'%s', place:'%s'}))}"
LGD = {"West Godavari": "748", "Kurnool": "511", "Guntur": "506", "Chittoor": "503"}   # the farmer's own district (never auto-picked)
def paddy(lang, crop, dist): return PADDY % (lang, crop, dist, LGD[dist])

def watch(pg, bag, ignore=()):
    pg.on("pageerror", lambda e: bag.append("pageerror: " + str(e)))
    pg.on("console", lambda m: m.type == "error" and not any(i in m.text for i in ignore) and bag.append("console: " + m.text[:160]))
    pg.on("requestfailed", lambda r: not any(i in r.url for i in ignore) and bag.append("failed: " + r.url[:120]))
    pg.on("response", lambda r: r.status >= 400 and not any(i in r.url for i in ignore) and bag.append(f"http {r.status}: {r.url[:120]}"))

async def price(pg): return num((await pg.locator(".pb-v").inner_text()).split("per")[0].split("కి")[0])

async def guest(b):
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = await ctx.new_page(); await pg.add_init_script("if(!localStorage.getItem('roles'))localStorage.setItem('roles',JSON.stringify({active:'farmer',list:['farmer'],chosen:true}));sessionStorage.setItem('roleSession','1');"); bag = []; watch(pg, bag)
    await pg.add_init_script(paddy("en", "Paddy", "West Godavari"))
    await pg.goto(URL); await pg.wait_for_selector(".up-current", timeout=60000)
    try: await pg.wait_for_selector(".price-big .live-line", timeout=15000)
    except Exception: pass
    await pg.wait_for_timeout(1200)
    q = await price(pg)
    # keyboard: focus + Enter opens, Escape closes; Close button; backdrop
    await pg.locator(".up-current").focus(); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(300)
    ok(await pg.locator(".sheet").count() == 1, "keyboard: Enter on the unit button opens the sheet")
    ok(await pg.evaluate("document.body.classList.contains('sheet-open')"), "page behind the sheet does not scroll")
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
    ok(await pg.locator(".sheet").count() == 0, "keyboard: Escape closes the sheet")
    await pg.locator(".up-current").click(); await pg.locator(".sheet").get_by_role("button", name="Close").click(); await pg.wait_for_timeout(200)
    ok(await pg.locator(".sheet").count() == 0, "Close button closes")
    await pg.locator(".up-current").click(); await pg.mouse.click(180, 40); await pg.wait_for_timeout(200)
    ok(await pg.locator(".sheet").count() == 0, "tap outside closes")
    # every weight unit
    for u, f in [("kg", 0.01), ("tonne", 10), ("quintal", 1)]:
        await pg.locator(".up-current").click(); sh = pg.locator(".sheet")
        await sh.get_by_role("radio", name=u, exact=True).click(); await sh.get_by_role("button", name="Done").click(); await pg.wait_for_timeout(250)
        v = await price(pg); ok(abs(v - q * f) <= max(0.02, q * f * 0.001), f"{u}: {v} = {q} x {f}")
    # every package type x a preset, and the button names it
    await pg.locator(".up-current").click(); sh = pg.locator(".sheet")
    await sh.get_by_role("button", name="More…").click()
    labels = {"bag": "bag", "sack": "sack", "gunny bag": "gunny bag", "crate": "crate", "box": "box", "carton": "carton", "basket": "basket", "bale": "bale", "package": "package"}
    for name, lab in labels.items():
        if await sh.get_by_role("radio", name=name, exact=True).count() == 0: ok(False, f"package {name} reachable"); continue
        await sh.get_by_role("radio", name=name, exact=True).click(); await sh.get_by_role("radio", name="40", exact=True).click(); await pg.wait_for_timeout(150)
        btn = await pg.locator(".up-current").inner_text()
        ok(f"40 kg {lab}" in btn and abs(num(btn.split("₹")[-1]) - round(q * 0.4)) <= 1, f"{name} 40 kg on the button: {btn.split(chr(10))[1:3]}")
    # every preset
    await sh.get_by_role("radio", name="bag", exact=True).click()
    bad = []
    for k in [20, 25, 30, 40, 45, 50, 60, 65, 70, 75, 80, 90, 100]:
        await sh.get_by_role("radio", name=str(k), exact=True).click()
        if await sh.locator(".unit-kg input").input_value() != str(k): bad.append(k)
    ok(not bad, f"all 13 presets fill the weight {bad}")
    for v, okv in [("0", ""), ("-5", ""), ("600", "500"), ("12.5", "12.5")]:
        await sh.locator(".unit-kg input").fill(v); await pg.wait_for_timeout(100)
        ok(await sh.locator(".unit-kg input").input_value() == okv, f"typed weight {v} -> {okv or 'empty (asks again)'}")
    await sh.locator(".unit-kg input").fill("80"); await sh.get_by_role("button", name="Done").click(); await pg.wait_for_timeout(300)
    # working panel opens and closes
    await pg.locator("details.equiv > summary").click(); await pg.wait_for_timeout(200)   # the working sits under "How was this worked out?"
    d = pg.locator(".up-work")
    await d.locator("summary").click(); ok(await d.get_attribute("open") is not None, "working panel opens")
    await d.locator("summary").click(); ok(await d.get_attribute("open") is None, "working panel closes")
    # calculator controls
    await pg.goto(URL + "#/calc"); await pg.wait_for_selector(".calc-result", timeout=20000)   # bag calculator page (Today's quantity box takes bags directly)
    await pg.locator(".calc input").first.fill("2400")
    await pg.get_by_label("Number of bags / crates").fill("10")
    await pg.get_by_role("button", name=re.compile("Bags of another weight")).click()
    lines = pg.locator(".calc-line"); ok(await lines.count() == 2, "calculator: add a second lot")
    await lines.nth(1).get_by_label("Number of bags / crates").fill("4"); await lines.nth(1).get_by_label("Net kg in each").fill("75")
    await pg.get_by_label("Loose kg (not in bags)").fill("12.5"); await pg.wait_for_timeout(300)
    r = await pg.locator(".calc-result").inner_text()
    ok("1,112.5 kg" in r, f"10 x 80 + 4 x 75 + 12.5 loose = 1,112.5 kg: {r[:60]!r}")
    await lines.nth(1).get_by_role("button", name="Remove").click(); await pg.wait_for_timeout(300)
    ok(await pg.locator(".calc-line").count() == 1 and "812.5 kg" in await pg.locator(".calc-result").inner_text(), "remove a lot: total follows")
    await pg.get_by_label("Number of bags / crates").fill(""); await pg.get_by_label("Loose kg (not in bags)").fill(""); await pg.wait_for_timeout(300)
    ok("Type how many bags" in await pg.locator(".calc-result").inner_text(), "empty quantity: asks, no total")
    ok(not bag, f"no console errors / failed requests on the guest flow {bag[:5]}")
    await ctx.close()

async def widths(b):
    for lang in ["en", "te"]:
        for w, h, mob in [(320, 640, True), (360, 780, True), (390, 844, True), (430, 932, True), (768, 1024, True), (1280, 900, False)]:
            ctx = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=mob, has_touch=mob)
            pg = await ctx.new_page(); await pg.add_init_script("if(!localStorage.getItem('roles'))localStorage.setItem('roles',JSON.stringify({active:'farmer',list:['farmer'],chosen:true}));sessionStorage.setItem('roleSession','1');"); bag = []; watch(pg, bag)
            await pg.add_init_script(paddy(lang, "Paddy", "West Godavari") + ";localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'West Godavari', place:'748', units:{Paddy:{u:'bag',kg:80}}}))")
            await pg.goto(URL); await pg.wait_for_selector("details.equiv", timeout=60000); await pg.wait_for_timeout(1500)
            await pg.locator("details.equiv > summary").click(); await pg.wait_for_timeout(200)
            await pg.locator(".up-work summary").click(); await pg.wait_for_timeout(200)
            iw = await pg.evaluate("innerWidth"); ok(iw == w, f"{lang} {w}px: page never grew wider than the screen while loading ({iw}px)")
            i1 = await pg.evaluate(AUDIT)
            await pg.locator(".up-current").click(); await pg.wait_for_timeout(300)
            i2 = await pg.evaluate(AUDIT)
            small = await pg.evaluate("""() => [...document.querySelectorAll('.sheet button, .sheet input, .up-current')]
              .map(e => [e.innerText || e.getAttribute('aria-label') || e.tagName, e.getBoundingClientRect()]).filter(([,r]) => r.width > 0 && (r.height < 36 || r.width < 36)).map(([t,r]) => `${t.trim().slice(0,12)} ${Math.round(r.width)}x${Math.round(r.height)}`)""")
            sheet_w = await pg.evaluate("document.querySelector('.sheet').getBoundingClientRect().width")
            ok(not i1 and not i2, f"{lang} {w}px: Today + sheet no overlap / overflow {(i1 + i2)[:3]}")
            ok(not small, f"{lang} {w}px: touch targets >= 36px {small[:6]}")
            ok(sheet_w <= min(w, 560) + 1, f"{lang} {w}px: sheet fits ({sheet_w:.0f}px)")
            ok(not bag, f"{lang} {w}px: no console errors {bag[:3]}")
            if w == 320 and lang == "te": await pg.screenshot(path="units_320_te.png")
            await ctx.close()

async def failures(b):
    async def tomato(route_fn, label, expect_rule):
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); await pg.add_init_script("if(!localStorage.getItem('roles'))localStorage.setItem('roles',JSON.stringify({active:'farmer',list:['farmer'],chosen:true}));sessionStorage.setItem('roleSession','1');"); bag = []; watch(pg, bag, ignore=("unit_rules", "Failed to load resource"))
        if route_fn: await pg.route(re.compile(r".*/rest/v1/unit_rules\?.*"), route_fn)
        await pg.add_init_script(paddy("en", "Tomato", "Chittoor"))
        await pg.goto(URL); await pg.wait_for_selector(".up-current", timeout=60000); await pg.wait_for_timeout(1500)
        t0 = time.time(); await pg.locator(".up-current").click(); sh = pg.locator(".sheet")
        await sh.get_by_role("radio", name="crate", exact=True).click(); await pg.wait_for_timeout(300)
        kg = await sh.locator(".unit-kg input").input_value()
        ok(time.time() - t0 < 3, f"{label}: picker usable at once")
        ok(kg == ("25" if expect_rule else ""), f"{label}: crate weight {'from the rule' if expect_rule else 'left empty, farmer asked'} ({kg!r})")
        await sh.locator(".unit-kg input").fill("20"); await sh.get_by_role("button", name="Done").click(); await pg.wait_for_timeout(300)
        ok("20 kg crate" in await pg.locator(".up-current").inner_text(), f"{label}: farmer's own weight works")
        ok(not bag, f"{label}: no page errors {bag[:3]}")
        await ctx.close()
    rule = [{"commodity": "Tomato", "unit": "crate", "net_kg": 25, "district": None, "market": None, "variety_key": None, "valid_from": "2024-01-01", "valid_to": None, "verified": True, "source": "TEST"}]
    await tomato(lambda r: r.fulfill(status=500, body='{"message":"down"}', content_type="application/json"), "rules API 500", False)
    await tomato(lambda r: r.fulfill(status=200, body="<html>not json", content_type="application/json"), "rules API invalid JSON", False)
    await tomato(lambda r: r.fulfill(status=200, body="[]", content_type="application/json"), "no rules (empty)", False)
    await tomato(lambda r: r.fulfill(status=200, body=json.dumps([{**rule[0], "net_kg": "25"}]), content_type="application/json"), "rule weight as text", True)
    await tomato(lambda r: r.fulfill(status=200, body=json.dumps([{**rule[0], "valid_to": "2025-01-01"}]), content_type="application/json"), "expired (stale) rule", False)
    async def slow(r): await asyncio.sleep(6); await r.fulfill(status=200, body=json.dumps(rule), content_type="application/json")
    await tomato(slow, "rules API slow (6 s)", False)
    # whole backend unreachable from the start
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
    await ctx.route(f"https://{REF}.supabase.co/**", lambda r: r.abort("internetdisconnected"))
    # weather comes from an outside provider that rate-limits test machines: a controlled reply keeps this test about the backend
    await ctx.route("**/api.open-meteo.com/**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"},
                    body=json.dumps({"current": {"time": "2026-12-16T18:15", "temperature_2m": 24.6, "relative_humidity_2m": 71, "precipitation": 0, "weather_code": 1},
                                     "daily": {"precipitation_sum": [0], "temperature_2m_max": [29], "precipitation_probability_max": [10]}})))
    pg = await ctx.new_page(); await pg.add_init_script("if(!localStorage.getItem('roles'))localStorage.setItem('roles',JSON.stringify({active:'farmer',list:['farmer'],chosen:true}));sessionStorage.setItem('roleSession','1');"); bag = []; watch(pg, bag, ignore=("supabase.co", "Failed to load resource", "Failed to fetch", "ERR_INTERNET"))
    await pg.add_init_script(paddy("en", "Paddy", "West Godavari"))
    await pg.goto(URL); await pg.wait_for_timeout(6000)
    has = await pg.locator(".up-current").count()
    ok(has == 1, "backend unreachable: Today still shows the unit selector")
    if has:
        await pg.locator(".up-current").click(); sh = pg.locator(".sheet")
        await sh.get_by_role("radio", name="bag", exact=True).click(); await pg.wait_for_timeout(200)
        ok(await sh.locator(".unit-kg input").input_value() == "80", "backend unreachable: paddy bag still starts at 80 kg (built in)")
        await sh.get_by_role("button", name="Done").click()
        ok("80 kg bag" in await pg.locator(".pb-v").inner_text() or "–" in await pg.locator(".pb-v").inner_text(), "backend unreachable: price shown per bag or a dash, never a wrong number")
    ok(not bag, f"backend unreachable: no page errors {bag[:3]}")
    # offline after load
    await ctx.unroute(f"https://{REF}.supabase.co/**"); await pg.goto(URL); await pg.wait_for_selector(".up-current", timeout=60000); await pg.wait_for_timeout(1500)
    await ctx.set_offline(True)
    await pg.locator(".up-current").click(); sh = pg.locator(".sheet")
    await sh.get_by_role("radio", name="kg", exact=True).click(); await sh.get_by_role("button", name="Done").click(); await pg.wait_for_timeout(300)
    ok("kg" in await pg.locator(".up-current").inner_text(), "offline: changing unit still works")
    await pg.reload(); await pg.wait_for_timeout(5000)
    ok(await pg.locator(".up-current").count() == 1, "offline reload: app opens from the phone's copy with the unit kept")
    await ctx.close()

UID = "00000000-0000-4000-8000-000000000001"
def jwt():
    e = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    return f'{e({"alg": "HS256", "typ": "JWT"})}.{e({"sub": UID, "role": "authenticated", "exp": int(time.time()) + 3600})}.sig'
USER = {"id": UID, "aud": "authenticated", "role": "authenticated", "phone": "919999999999", "user_metadata": {}, "app_metadata": {}, "created_at": "2026-12-01T00:00:00Z"}
SESSION = {"access_token": jwt(), "refresh_token": "r", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "user": USER}
PROFILE = {"id": UID, "name": "Test Admin", "role": "admin", "district": "Guntur", "main_crops": ["Paddy"], "created_at": "2026-12-01T00:00:00Z"}
FLAGS = [{"arrival_date": "2026-08-05", "market": "Vemuru APMC", "commodity": "Maize", "variety": "Hybrid", "grade": "FAQ", "crop": "Maize",
          "modal_price": 245, "series_median": 2400, "ratio": 0.1021, "guess": "/10", "status": "open"}]
RULES = [{"id": 1, "commodity": "Tomato", "unit": "crate", "net_kg": 25, "market": "Madanapalli", "district": None, "basis": "published",
          "source": "FreshPlaza", "source_url": None, "valid_from": "2024-01-01", "valid_to": None, "verified": True},
         {"id": 2, "commodity": "Paddy", "unit": "bag", "net_kg": 75, "market": None, "district": "Guntur", "basis": "admin",
          "source": "test", "source_url": None, "valid_from": "2026-12-01", "valid_to": None, "verified": False}]
writes = []
async def handle(route):
    req = route.request; u = req.url
    j = lambda x: route.fulfill(status=200, content_type="application/json", body=json.dumps(x))
    if req.method in ("POST", "PATCH", "DELETE") and "/rest/v1/" in u and "/rpc/" not in u:
        writes.append((req.method, u.split("/rest/v1/")[1], req.post_data)); return await route.fulfill(status=201, content_type="application/json", body="[]")
    if "/auth/v1/user" in u: return await j(USER)
    if "/rest/v1/profiles" in u: return await j(PROFILE if "id=eq" in u else [PROFILE])
    if "/rpc/unit_anomaly_list" in u: return await j(FLAGS)
    if "/rest/v1/unit_rules" in u: return await j(RULES)
    if "/rest/v1/admin_overview" in u: return await j({})
    if "/rest/v1/rpc/" in u: return await j([])
    if "/rest/v1/" in u and "mandi_prices" not in u and "mandi_weekly" not in u: return await j([])
    return await route.continue_()

async def admin(b):
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
    await ctx.route(f"https://{REF}.supabase.co/**", handle)
    pg = await ctx.new_page(); await pg.add_init_script("if(!localStorage.getItem('roles'))localStorage.setItem('roles',JSON.stringify({active:'farmer',list:['farmer'],chosen:true}));sessionStorage.setItem('roleSession','1');"); bag = []; watch(pg, bag)
    await pg.add_init_script(f"localStorage.setItem('sb-{REF}-auth-token', {json.dumps(json.dumps(SESSION))});" + paddy("en", "Paddy", "Guntur"))
    # package-size report form
    await pg.goto(URL + "#/report"); await pg.wait_for_selector("#unit", timeout=60000); await pg.wait_for_timeout(1000)
    u = pg.locator("#unit"); sel = u.locator("select").nth(2)
    opts = await sel.locator("option").all_inner_texts()
    ok(opts == ["bag", "sack", "gunny bag", "crate", "box", "carton", "basket", "bale"], f"report form offers every package type: {opts}")
    await sel.select_option("sack"); await u.get_by_label("Crop in one (kg)").fill("45"); await u.get_by_role("button", name=re.compile("Send")).click(); await pg.wait_for_timeout(600)
    uw = [json.loads(w[2]) for w in writes if w[1].startswith("unit_reports")]
    ok(uw and uw[-1]["unit"] == "sack" and uw[-1]["net_kg"] == 45, f"sack 45 kg sent for review: {uw[-1:]}")
    # Admin > Units
    await pg.goto(URL + "#/admin"); await pg.wait_for_timeout(2500)
    await pg.get_by_role("button", name="Units", exact=True).click(); await pg.wait_for_timeout(800)
    t = await pg.locator("main").inner_text()
    ok("Vemuru APMC" in t and "/10" in t and "₹2,400" in t, "flag listed with market, guess and usual price")
    ok("Tomato: 25 kg crate" in t and "Madanapalli" in t and "not checked" in t, "rules listed with place and checked state")
    await pg.get_by_role("button", name="Unit change: keep out").click(); await pg.wait_for_timeout(500)
    pw = [w for w in writes if w[0] == "PATCH" and w[1].startswith("unit_anomalies")]
    ok(pw and json.loads(pw[-1][2])["status"] == "unit_change" and "market=eq.Vemuru" in pw[-1][1] and "arrival_date=eq.2026-08-05" in pw[-1][1], f"review saved for exactly that quote: {pw[-1][1][:120] if pw else None}")
    await pg.get_by_role("button", name=re.compile("Add a package size")).click()
    await pg.get_by_label("Crop", exact=True).fill("Onion"); await pg.get_by_label("One holds (net)").fill("50")
    await pg.locator(".var-edit").get_by_role("button", name="Save").click(); await pg.wait_for_timeout(300)
    ok("Give the source" in await pg.locator("main").inner_text(), "rule without a source refused")
    await pg.get_by_label("Source", exact=True).fill("Kurnool market committee notice"); await pg.get_by_label("Source link").fill("https://example.org/n")
    await pg.get_by_label("Checked: show to farmers").check()
    await pg.locator(".var-edit").get_by_role("button", name="Save").click(); await pg.wait_for_timeout(500)
    ins = [json.loads(w[2]) for w in writes if w[0] == "POST" and w[1].startswith("unit_rules")]
    ok(ins and ins[-1]["commodity"] == "Onion" and ins[-1]["net_kg"] == 50 and ins[-1]["verified"] is True and ins[-1]["source"].startswith("Kurnool"), f"rule saved: {ins[-1:]}")
    await pg.get_by_role("button", name="Mark checked").click(); await pg.wait_for_timeout(300)
    await pg.get_by_role("button", name="End today").first.click(); await pg.wait_for_timeout(300)
    pr = [(w[1], json.loads(w[2])) for w in writes if w[0] == "PATCH" and w[1].startswith("unit_rules")]
    ok(any("id=eq.2" in a and b2.get("verified") is True for a, b2 in pr) and any("valid_to" in b2 for _, b2 in pr), f"verify and end send the right updates: {pr}")
    ok(not [w for w in writes if w[0] == "DELETE"], "rules are ended, never deleted")
    issues = await pg.evaluate(AUDIT); ok(not issues, f"admin units no overlap {issues}")
    await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
    ok("కొలమానం" in await pg.locator("main").inner_text(), "admin units in Telugu")
    issues = await pg.evaluate(AUDIT); ok(not issues, f"Telugu admin units no overlap {issues}")
    ok(not bag, f"admin: no console errors / failed requests {bag[:5]}")
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for part in (guest, widths, failures, admin):
            try: await part(b)
            except Exception as e: ok(False, f"STOPPED in {part.__name__}: {str(e).splitlines()[0]} | " + " / ".join(l.strip() for l in str(e).splitlines() if "locator(" in l or "intercepts" in l)[:300])
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
