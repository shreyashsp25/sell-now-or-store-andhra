"""Price movement + why, best mandi after transport, price alerts (guest, local), grade/freshness in Prices."""
import asyncio, re, sys
from playwright.async_api import async_playwright
from unitpick import choose_unit
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
num = lambda s: float(re.sub(r"[^0-9.]", "", s.replace(",", "")) or 0)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); await pg.add_init_script("if(!localStorage.getItem('roles'))localStorage.setItem('roles',JSON.stringify({active:'farmer',list:['farmer'],chosen:true}));sessionStorage.setItem('roleSession','1');"); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Groundnut', district:'Kurnool', place:'511', qty: 20, moneyWeeks: 12}))}")   # a crop with a fresh Kurnool price: movement shows only then
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(3000)
        await pg.evaluate("document.querySelectorAll('details.more-sec, details.in-more').forEach(d => d.open = true)"); await pg.wait_for_timeout(1500)   # price movement, best mandi and alerts live under "More"
        try: await pg.wait_for_selector(".mv-row", timeout=20000)
        except Exception: pass
        mv = pg.locator(".card", has=pg.locator(".mv"))
        ok(await mv.count() == 1, "price movement card shown")
        txt = await mv.inner_text()
        ok("In a week" in txt or "Not enough reports" in txt, f"week change or honest 'not enough': {txt[:140]!r}")
        ok(re.search(r"[▲▼•] ₹[\d,]+", txt) is not None and re.search(r"\d+\.\d%", txt) is None, "change in rupees with a direction arrow (no per cent for farmers)")
        await pg.get_by_role("button", name=re.compile("Why did the price change")).click(); await pg.wait_for_timeout(400)
        why = await pg.locator(".why").inner_text()
        ok("not proof of the cause" in why, "why list labelled as observations, not proof")
        ok(len(await pg.locator(".why li").all()) >= 2, f"at least one observation: {why[:200]!r}")
        # best mandi
        await pg.locator(".qty-stepper input").first.fill("20"); await pg.wait_for_timeout(500)   # no default quantity: the farmer types it
        bm = pg.locator(".card", has=pg.locator("h2", has_text="Best mandi after transport"))
        ok("Type what a vehicle costs" in await bm.inner_text(), "best mandi asks for the vehicle cost first, no guess")
        await bm.get_by_label("Vehicle hire per km (₹)").fill("40"); await pg.wait_for_timeout(500)
        items = await bm.locator(".bm li").all()
        ok(len(items) >= 1, f"mandis ranked: {len(items)}")
        nets = [num((await li.locator(".right b").inner_text())) for li in items]
        ok(nets == sorted(nets, reverse=True), f"ranked by price after trip cost: {nets[:5]}")
        ok("straight line between mandis × 1.3" in await bm.inner_text(), "distance assumption shown to the farmer (between mandis, × 1.3)")
        await bm.get_by_label("Vehicle hire per km (₹)").fill("0"); await pg.wait_for_timeout(400)
        nets0 = [num((await li.locator(".right b").inner_text())) for li in await bm.locator(".bm li").all()]
        ok(nets0 and nets0[0] >= nets[0], "free transport: top net price is at least as high")
        # alerts as guest, in bags
        sh = await choose_unit(pg, "bag", close=False)
        if await sh.get_by_role("button", name="Done").is_disabled():   # no known bag weight here: the farmer types it (the app never guesses)
            await sh.locator(".unit-kg input").fill("50"); await pg.wait_for_timeout(200)
        await sh.get_by_role("button", name="Done").click(); await pg.wait_for_timeout(300)
        al = pg.locator(".card", has=pg.locator("h2", has_text="Price alert"))
        ok("80 kg bag" in await al.inner_text() or "bag" in await al.inner_text(), "alert price asked in the farmer's unit")
        await al.get_by_role("button", name="Falls below").click()
        await al.locator("input").fill("100000"); await al.get_by_role("button", name=re.compile("Set alert")).click(); await pg.wait_for_timeout(600)
        ok("Alert saved" in await al.inner_text(), "alert saved (guest: this phone)")
        stored = await pg.evaluate("JSON.parse(localStorage.getItem('priceAlerts')||'[]')")
        kg = stored[0]["unit_kg"] if stored else None   # the bag weight the farmer chose (a mandi rule, or typed)
        ok(len(stored) == 1 and kg and abs(stored[0]["target_rs_q"] - 100000 * 100 / kg) < 1 and (stored[0].get("market") or "").endswith("APMC"),
           f"kept per quintal, watching the mandi by its feed name: {stored}")
        await al.locator("input").fill("-5"); await al.get_by_role("button", name=re.compile("Set alert")).click(); await pg.wait_for_timeout(300)
        ok("above 0" in await al.inner_text(), "bad price refused")
        await pg.reload(); await pg.wait_for_timeout(6000)
        hit = await pg.locator(".al-hit").count()
        ok(hit >= 1, "alert hit shown on reopening (the mandi's price is below the target)")
        if hit: ok("₹1,00,000" in await pg.locator(".al-hit").first.inner_text(), "hit shown in the bag unit: " + await pg.locator(".al-hit").first.inner_text())
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Today no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
        await pg.evaluate("document.querySelectorAll('details.more-sec, details.in-more').forEach(d => d.open = true)"); await pg.wait_for_timeout(800)
        try:
            await pg.get_by_role("button", name=re.compile("ధర ఎందుకు మారింది")).click(); await pg.wait_for_timeout(300)
        except Exception: pass
        await pg.screenshot(path="market_te.png", full_page=True)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu no overlap {issues}")
        ok("రవాణా ఖర్చు తర్వాత" in await pg.locator("main").inner_text(), "Telugu labels")
        # remove alert
        al = pg.locator(".card", has=pg.locator("h2", has_text="ధర హెచ్చరిక"))
        await al.get_by_role("button", name="తీసివేయి").click(); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("JSON.parse(localStorage.getItem('priceAlerts')||'[]').length") == 0, "alert removed")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
