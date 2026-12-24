import asyncio, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
from unitpick import choose_unit
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Tomato', district:'Chittor'}))}")
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(3000)
        card = pg.locator(".card", has_text="Next few weeks")
        ok(await card.count() == 1, "short forecast card on Today")
        await card.evaluate("c => c.querySelectorAll('details.expert').forEach(d => d.open = false)"); await pg.wait_for_timeout(200)   # seed.py opens every "More" section
        txt = await card.inner_text()
        ok("In 1 week" in txt and "In 4 weeks" in txt, "tested horizons shown")
        ok(re.search(r"Price may (stay near|rise to about|fall to about) ₹", txt) is not None and "Tested on past weeks" not in txt, "farmers read one sentence in rupees; test numbers are not on the card face")
        await card.evaluate("c => c.querySelectorAll('details').forEach(d => d.open = true)"); await pg.wait_for_timeout(300)
        ok("Tested on past weeks it never saw" in await card.inner_text(), "test results kept for experts (under 'For experts')")
        await card.get_by_role("button", name=re.compile("What moved")).click(); await pg.wait_for_timeout(300)
        w = await card.locator(".why").inner_text()
        ok("SHAP" not in w and "not proof" in w, f"factors, not causes, without jargon: {w[:160]!r}")
        # unit change must not change the forecast's % (only the unit)
        before = await card.locator(".sh-top b").first.inner_text()
        await choose_unit(pg, "kg")
        after = await card.locator(".sh-top b").first.inner_text()
        n = lambda s: float(re.sub(r"[^0-9.]", "", s.replace(",", "")))
        ok(abs(n(before) / 100 - n(after)) < 0.6, f"same forecast in kg: {before} per quintal -> {after} per kg")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
        ok("రాబోయే కొన్ని వారాలు" in await pg.locator("main").inner_text(), "Telugu")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu no overlap {issues}")
        # a crop where nothing passed: honest message
        await pg.evaluate("localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'Guntur'}))")
        await pg.reload(); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(2500)
        ok(await pg.locator(".card", has_text="Next few weeks").count() == 0, "paddy: nothing passed -> no empty 'no forecast' card")
        # prices chart
        await pg.goto(URL + "#/prices"); await pg.wait_for_selector(".chart-opts", timeout=60000)
        await pg.get_by_role("button", name="5 years").click(); await pg.locator(".chart-opts input").first.check(); await pg.wait_for_timeout(400)
        ok(await pg.locator("figure.chart path.cmp").count() == 1, "last-year line drawn " + str(await pg.locator("figure.chart path").evaluate_all("e=>e.map(x=>x.getAttribute(\"class\"))")))
        if await pg.locator(".chart-opts input").count() > 1:
            await pg.locator(".chart-opts input").nth(1).check(); await pg.wait_for_timeout(300)
            ok(await pg.locator("figure.chart line.refl").count() == 1, "MSP line drawn")
        ok("Prices in ₹ per" in await pg.locator(".card", has=pg.locator(".chart-opts")).inner_text(), "chart unit stated")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
