import asyncio, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'Kurnool'}))}")
        await pg.goto(URL + "#/prices"); await pg.wait_for_selector(".rc-svg", timeout=60000)
        ok(await pg.locator(".rc-all").count() == 1, "all-Andhra line drawn")
        for d in ["7 days", "45 days", "30 days"]:
            await pg.get_by_role("button", name=d, exact=True).click(); await pg.wait_for_timeout(300)
            ok(await pg.locator(".rc-svg").count() == 1, f"range {d}")
        chips = pg.locator(".rc-chips .chip")
        ok(await chips.count() >= 1, f"mandis to compare: {await chips.count()}")
        for i in range(min(4, await chips.count())):
            if await chips.nth(i).is_enabled(): await chips.nth(i).click(); await pg.wait_for_timeout(200)
        n = await pg.locator(".rc-chips .chip.on").count()
        ok(1 <= n <= 3, f"at most 3 mandis picked: {n}")
        ok(await pg.locator(".rc-m, .rc-mdot").count() >= 1, "picked mandis drawn")
        await pg.get_by_role("button", name="Choose dates").click(); await pg.wait_for_timeout(300)
        # months are a list in the user's language now (the browser's month box showed "Nov 2026" in English on Telugu screens)
        await pg.get_by_label("From (month)").select_option("2019-01"); await pg.get_by_label("To (month)").select_option("2019-12"); await pg.wait_for_timeout(500)
        ok("January 2019" in await pg.get_by_label("From (month)").inner_text(), "month list reads as month names")
        d = await pg.locator("figure.chart path.hist").get_attribute("d")
        ok(d is not None and len(d) > 50, "custom range drawn")
        rows = await pg.locator(".db li").all()
        ok(len(rows) >= 2, f"districts listed: {len(rows)}")
        vals = [float(re.sub(r"[^0-9.]", "", (await r.locator(".db-v b").inner_text()).replace(",", ""))) for r in rows]
        ok(vals == sorted(vals, reverse=True), "districts sorted by price")
        ok(await pg.locator(".db li.mine").count() <= 1, "own district highlighted")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
        await pg.screenshot(path="board_te.png", full_page=True)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu no overlap {issues}")
        ok("ఈ వారం ప్రతి జిల్లాలో ధర" in await pg.locator("main").inner_text(), "Telugu titles")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
