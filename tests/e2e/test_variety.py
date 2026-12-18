"""Varieties: each variety's own mandi price, search, no-price varieties, market list, Telugu/English, Prices tab."""
import asyncio, re, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
num = lambda s: int(re.sub(r"[^0-9]", "", s) or 0)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Dry Chillies', district:'Guntur'}))}")
        await pg.goto(URL); await pg.wait_for_selector(".variety-card .var-row", timeout=60000); await pg.wait_for_timeout(1500)
        card = pg.locator(".variety-card")
        rows = card.locator(".var-list > .var-row")
        n = await rows.count(); ok(n >= 4, f"chilli varieties listed with prices: {n}")
        prices = [num(await rows.nth(i).locator(".var-price").inner_text()) for i in range(1, min(n, 7))]
        ok(len(set(prices)) >= 3, f"different varieties have different prices: {prices}")
        ok(prices == sorted(prices, reverse=True), "sorted highest price first")
        txt = await card.inner_text(); ok("Guntur" in txt and "Agmarknet" in txt, "names, place and source shown")
        p0 = num(await pg.locator(".pb-v").inner_text())
        # choose the cheapest named variety in the top list and check the main price follows it
        target = rows.nth(min(n, 7) - 1); tname = (await target.locator("b").inner_text()).strip(); tprice = num(await target.locator(".var-price").inner_text())
        await target.click(); await pg.wait_for_timeout(1200)
        p1 = num(await pg.locator(".pb-v").inner_text())
        ok(abs(p1 - tprice) <= 10 and p1 != p0, f"price follows the chosen variety '{tname}': {p0} -> {p1} (variety {tprice})")
        ok(await pg.locator(".var-tag").count() == 1, "price card says whose price it is")
        ok(await card.locator(".var-row.on").count() == 1 and await card.locator(".var-row.on[aria-checked=true]").count() == 1, "selection clearly marked")
        await card.locator(".var-markets summary").click(); await pg.wait_for_timeout(300)
        ok(await card.locator(".var-markets li").count() >= 1, "price in each mandi listed")
        # search + no-price varieties
        await card.locator(".var-search").fill("teja"); await pg.wait_for_timeout(300)
        t2 = await card.inner_text(); ok("Teja" in t2, f"search finds Teja: {t2[:120]!r}")
        teja = card.locator(".var-row", has_text="Teja")
        if "No mandi in Andhra" in t2:
            await teja.first.click(); await pg.wait_for_timeout(1000)
            ok(await pg.locator(".notice", has_text="No recent mandi price for Teja").count() == 1, "no-price variety: clearly says so, no invented price")
        else:
            ok(True, "Teja has a recent mandi price")
        await card.locator(".var-search").fill(""); await pg.wait_for_timeout(300)
        await card.locator(".var-row", has_text=tname).first.click(); await pg.wait_for_timeout(800)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap (English) {issues}")
        # Telugu: same variety kept
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(1500)
        t3 = await pg.locator(".variety-card").inner_text()
        ok("మీ రకం" in t3 and "అగ్‌మార్క్‌నెట్" in t3, "Telugu labels")
        ok(await pg.locator(".variety-card .var-row.on").count() == 1 and num(await pg.locator(".pb-v").inner_text()) == p1, "language switch keeps the variety and its price")
        await pg.screenshot(path="variety_te.png", full_page=True)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap (Telugu) {issues}")
        # paddy: merged spellings, Telugu names
        await pg.evaluate("localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'East Godavari'}))"); await pg.reload()
        await pg.wait_for_selector(".variety-card .var-row", timeout=60000); await pg.wait_for_timeout(1200)
        t4 = await pg.locator(".variety-card").inner_text()
        ok("ఎంటీయూ 1001 (విజేత)" in t4 or "బీపీటీ 5204" in t4, "paddy varieties in Telugu with merged spellings")
        ok(t4.count("1001") <= 2, "1001 and MTU-1001 shown once")
        # Prices tab uses the same choice
        await pg.locator(".variety-card .var-row").nth(1).click(); await pg.wait_for_timeout(800)
        await pg.locator(".tabbar a").nth(1).click(force=True); await pg.wait_for_selector(".variety-card", timeout=30000); await pg.wait_for_timeout(1500)
        ok(await pg.locator(".variety-card .var-row.on").count() == 1, "Prices tab: same variety chosen")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Prices tab no overlap {issues}")
        await pg.screenshot(path="variety_prices_te.png", full_page=True)
        # big text
        await pg.evaluate("localStorage.setItem('textSize','big')"); await pg.goto(URL); await pg.wait_for_selector(".variety-card .var-row", timeout=60000); await pg.wait_for_timeout(1200)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"big text no overlap {issues}")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
