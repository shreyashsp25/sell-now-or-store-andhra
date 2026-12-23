"""Varieties: each variety's own mandi price (Prices tab card: compare, search, mandi list), chosen on Today with the
variety selector; the main price follows the variety; Telugu/English keep the choice."""
import asyncio, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
num = lambda s: int(re.sub(r"[^0-9]", "", s.split("·")[0]) or 0)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Dry Chillies', district:'Guntur'}))}")
        # Prices tab: compare varieties
        await pg.goto(URL + "#/prices"); await pg.wait_for_selector(".variety-card .var-row", timeout=60000); await pg.wait_for_timeout(1500)
        card = pg.locator(".variety-card")
        rows = card.locator(".var-list > .var-row")
        n = await rows.count(); ok(n >= 4, f"chilli varieties listed with prices: {n}")
        prices = [num(await rows.nth(i).locator(".var-price").inner_text()) for i in range(1, min(n, 7))]
        ok(len(set(prices)) >= 3, f"different varieties have different prices: {prices}")
        ok(prices == sorted(prices, reverse=True), "sorted highest price first")
        txt = await card.inner_text(); ok("Agmarknet" in txt, "source shown")
        await card.locator(".var-search").fill("teja"); await pg.wait_for_timeout(300)
        ok("Teja" in await card.inner_text(), "search finds Teja")
        await card.locator(".var-search").fill(""); await pg.wait_for_timeout(300)
        target = rows.nth(min(n, 7) - 1); tname = (await target.locator("b").inner_text()).strip(); tprice = num(await target.locator(".var-price").inner_text())
        await target.click(); await pg.wait_for_timeout(600)
        await card.locator(".var-markets summary").click(); await pg.wait_for_timeout(300)
        ok(await card.locator(".var-markets li").count() >= 1, "price in each mandi listed")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Prices no overlap {issues}")
        # Today: the same variety is chosen and the main price follows it
        await pg.locator(".tabbar a").nth(0).click(force=True); await pg.wait_for_selector(".vp-current", timeout=30000); await pg.wait_for_timeout(1500)
        ok(tname in await pg.locator(".vp-current").inner_text(), f"Today shows the variety chosen on Prices: {tname}")
        pb = await pg.locator(".price-big").inner_text(); p1 = num(await pg.locator(".pb-v").inner_text())
        # since the farmer price-reliability rules, Today shows the variety's price only from the farmer's own district;
        # otherwise it must say so and name the variety (never pass another district's price off as local)
        ok(abs(p1 - tprice) <= 10 or (p1 == 0 and f"Price of {tname}" in pb and "none in your district" in pb),
           f"price follows the chosen variety '{tname}' or says honestly it has no local price: {p1} (variety {tprice}) {pb[:120]!r}")
        ok(await pg.locator(".var-tag").count() == 1, "price card says whose price it is")
        await pg.locator(".vp-current").click(); await pg.wait_for_selector(".sheet")
        await pg.locator(".sheet .vp-dk").click(); await pg.wait_for_timeout(800)
        p0 = num(await pg.locator(".pb-v").inner_text())
        ok(p0 != p1 and await pg.locator(".var-tag").count() == 0, f"'I don't know my variety' -> general price {p0}")
        await pg.locator(".vp-current").click(); await pg.wait_for_selector(".sheet")
        await pg.locator(".sheet .var-search").fill(tname[:6]); await pg.wait_for_timeout(300)
        await pg.locator(".sheet .vp-row .vp-main", has_text=tname).first.click(); await pg.wait_for_timeout(800)
        # Telugu keeps the variety and price
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(1500)
        ok(num(await pg.locator(".pb-v").inner_text()) == p1, "language switch keeps the variety and its price")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Today Telugu no overlap {issues}")
        # paddy: merged spellings, Telugu names (Prices card)
        await pg.evaluate("localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'East Godavari'}))")
        await pg.goto(URL + "#/prices"); await pg.wait_for_selector(".variety-card .var-row", timeout=60000); await pg.wait_for_timeout(1200)
        t4 = await pg.locator(".variety-card").inner_text()
        ok("మీ రకం" in t4, "Telugu labels")
        ok(t4.count("1001") <= 2, "1001 and MTU-1001 shown once")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Prices Telugu no overlap {issues}")
        await pg.evaluate("localStorage.setItem('textSize','big')"); await pg.goto(URL); await pg.wait_for_selector(".vp-current", timeout=60000); await pg.wait_for_timeout(1200)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"big text no overlap {issues}")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
