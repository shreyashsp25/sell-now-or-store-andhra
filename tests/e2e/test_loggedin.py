"""Logged-in screens with a mocked session (nothing is written to the real database):
quality form (crop-specific checks, self/lab, saved privately), unit-size form, admin varieties + history tabs."""
import asyncio, json, re, sys, time, base64
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
REF = "ynokxkmmuxvthlmzjtql"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
UID = "00000000-0000-4000-8000-000000000001"
def jwt():
    h = base64.urlsafe_b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode()).decode().rstrip("=")
    p = base64.urlsafe_b64encode(json.dumps({"sub": UID, "role": "authenticated", "exp": int(time.time()) + 3600}).encode()).decode().rstrip("=")
    return f"{h}.{p}.sig"
USER = {"id": UID, "aud": "authenticated", "role": "authenticated", "phone": "919999999999", "user_metadata": {}, "app_metadata": {}, "created_at": "2026-12-01T00:00:00Z"}
SESSION = {"access_token": jwt(), "refresh_token": "r", "token_type": "bearer", "expires_in": 3600, "expires_at": int(time.time()) + 3600, "user": USER}
PROFILE = {"id": UID, "name": "Test Admin", "role": "admin", "district": "Guntur", "main_crops": ["Paddy"], "created_at": "2026-12-01T00:00:00Z"}
QP = [{"crop": "Paddy", "key": "moisture", "name_en": "Moisture", "name_te": "తేమ", "unit": "%", "sort": 1, "active": True},
      {"crop": "Paddy", "key": "grain_length", "name_en": "Grain length", "name_te": "గింజ పొడవు", "unit": "mm", "sort": 2, "active": True},
      {"crop": "Mango", "key": "ripeness", "name_en": "Ripeness", "name_te": "పక్వత", "unit": "raw/half/ripe", "sort": 1, "active": True},
      {"crop": "*", "key": "moisture", "name_en": "Moisture", "name_te": "తేమ", "unit": "%", "sort": 1, "active": True}]
VAR = [{"crop": "Paddy", "key": "bpt-5204", "name_en": "BPT 5204", "name_te": "బీపీటీ 5204", "aliases": ["BPT-5204"], "sort": 1, "active": True}]
QS = [{"crop": "Paddy", "param": "moisture", "max_value": 17, "spec": "MSP FAQ", "source": "Dept of Food & Public Distribution, uniform specifications"}]
HIST = [{"id": 1, "at": "2026-12-17T03:00:00Z", "by_user": UID, "tbl": "crop_varieties", "action": "UPDATE", "row_key": "bpt-5204",
         "old_row": {"name_te": "బీపీటీ"}, "new_row": {"name_te": "బీపీటీ 5204"}}]
writes = []
async def handle(route):
    req = route.request; u = req.url
    if req.method in ("POST", "PATCH", "DELETE") and "/rest/v1/" in u and "/rpc/" not in u:
        writes.append((req.method, u.split("/rest/v1/")[1].split("?")[0], req.post_data))
        return await route.fulfill(status=201, content_type="application/json", body="[]")
    def j(x): return route.fulfill(status=200, content_type="application/json", body=json.dumps(x))
    if "/auth/v1/user" in u: return await j(USER)
    if "/rest/v1/profiles" in u: return await j(PROFILE if "id=eq" in u and "maybe" not in u else [PROFILE])
    if "/rest/v1/quality_params" in u: return await j(QP)
    if "/rest/v1/quality_specs" in u: return await j(QS)
    if "/rest/v1/lot_quality" in u: return await j([{"id": 9, "crop": w_crop[0], "basis": "lab", "lab_name": "ANGRAU lab", "vals": {"moisture": "14"}, "sold_price_rs_q": 2300, "created_at": "2026-12-17T03:00:00Z"}] if writes else [])
    if "/rest/v1/crop_varieties" in u: return await j(VAR)
    if "/rest/v1/change_history" in u: return await j(HIST)
    if "/rest/v1/admin_overview" in u: return await j({})
    if "/rest/v1/rpc/" in u: return await j([])
    if "/rest/v1/" in u and "mandi_prices" not in u and "mandi_weekly" not in u: return await j([])
    return await route.continue_()
w_crop = ["Paddy"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        await ctx.route(f"https://{REF}.supabase.co/**", handle)
        pg = await ctx.new_page(); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script(f"localStorage.setItem('sb-{REF}-auth-token', {json.dumps(json.dumps(SESSION))});"
                                 "if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'Guntur'}))}")
        await pg.goto(URL + "#/report"); await pg.wait_for_selector("#quality", timeout=60000); await pg.wait_for_timeout(1200)
        q = pg.locator("#quality")
        t = await q.inner_text()
        ok("Moisture (%)" in t and "Grain length (mm)" in t, "paddy's own quality checks")
        await q.get_by_role("button", name="Save").click(); await pg.wait_for_timeout(300)
        ok("Fill at least one check" in await q.inner_text(), "empty form refused")
        await q.get_by_label("Moisture (%)").fill("19"); await pg.wait_for_timeout(200)
        ok("Above a limit" in await q.locator(".faq").inner_text() and await q.locator(".faq li.bad").count() == 1, "19% moisture flagged against the 17% MSP limit")
        await q.get_by_label("Moisture (%)").fill("14"); await pg.wait_for_timeout(200)
        ok(await q.locator(".faq li.good").count() == 1 and "Source: Dept of Food" in await q.locator(".faq").inner_text(), "14% within limit, source shown")
        await q.get_by_role("button", name="Lab tested").click()
        await q.get_by_label("Lab name").fill("ANGRAU lab"); await q.get_by_label(re.compile("Price you got")).fill("2300")
        await q.get_by_role("button", name="Save").click(); await pg.wait_for_timeout(800)
        ins = [w for w in writes if w[1] == "lot_quality"]
        body = json.loads(ins[0][2]) if ins else {}
        ok(body.get("basis") == "lab" and body.get("vals") == {"moisture": "14"} and body.get("sold_price_rs_q") == 2300, f"saved as lab-tested, private: {body}")
        ok("Lab tested" in await q.locator(".ql-mine").inner_text(), "own saved lot listed with its basis")
        ok("does not put a price on quality yet" in await q.inner_text(), "says quality is not priced yet")
        # unit size form
        u = pg.locator("#unit")
        await u.locator("select").nth(2).select_option("bag")
        await u.get_by_label("Crop in one (kg)").fill("600"); await u.get_by_role("button", name=re.compile("Send")).click(); await pg.wait_for_timeout(300)
        ok("between 1 and 500" in await u.inner_text(), "impossible bag weight refused")
        await u.get_by_label("Crop in one (kg)").fill("75"); await u.get_by_role("button", name=re.compile("Send")).click(); await pg.wait_for_timeout(600)
        uw = [json.loads(w[2]) for w in writes if w[1] == "unit_reports"]
        ok(uw and uw[0]["net_kg"] == 75 and uw[0]["unit"] == "bag" and uw[0]["district"] == "Guntur", f"bag size sent for review: {uw}")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"report page no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
        ok("నా పంట నాణ్యత" in await pg.locator("main").inner_text() and "తేమ" in await q.inner_text(), "Telugu quality form")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu report page no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(500)
        # admin: varieties + history
        await pg.goto(URL + "#/admin"); await pg.wait_for_timeout(2500)
        await pg.get_by_role("button", name="Varieties", exact=True).click(); await pg.wait_for_timeout(800)
        ok("BPT 5204" in await pg.locator("main").inner_text(), "admin sees varieties")
        await pg.get_by_role("button", name=re.compile("Add a variety")).click()
        ve = pg.locator(".var-edit")
        await ve.get_by_label("Name (English)").fill("MTU 1318"); await ve.get_by_role("button", name="Save", exact=True).click(); await pg.wait_for_timeout(300)
        ok("Type both" in await pg.locator("main").inner_text(), "Telugu name required")
        await ve.get_by_label("Name (Telugu)").fill("ఎంటీయూ 1318"); await ve.get_by_label("Mandi spellings").fill("MTU-1318, MTU 1318")
        await ve.get_by_role("button", name="Save", exact=True).click(); await pg.wait_for_timeout(600)
        vw = [json.loads(w[2]) for w in writes if w[1] == "crop_varieties"]
        ok(vw and vw[-1]["key"] == "mtu-1318" and vw[-1]["aliases"] == ["MTU-1318", "MTU 1318"] and vw[-1]["crop"] == "Paddy", f"variety added: {vw[-1] if vw else None}")
        await pg.get_by_role("button", name="Change history", exact=True).click(); await pg.wait_for_timeout(800)
        h = await pg.locator("main").inner_text()
        ok("crop_varieties" in h and "→" in h, "change history with before → after")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"admin no overlap {issues}")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
