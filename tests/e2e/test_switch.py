"""A crop's or place's price never carries over to another crop or place (owner's report 25 Dec 2026: in Kurnool,
Groundnut -> Paddy showed groundnut's ₹7,410 as paddy's price and valued 100 quintals at ₹7.41 lakh).
Real data, local or live build. Today: crop change and district change; Mill and Trader: crop change."""
import asyncio, json, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
num = lambda s: [int(x.replace(",", "")) for x in re.findall(r"₹\s?([\d,]{3,})", s)]

async def page(b, sel, role=None):
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    init = f"if(!sessionStorage.getItem('seeded')){{sessionStorage.setItem('seeded','1');localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({json.dumps(sel)}));}}"
    if role: init += f"localStorage.setItem('roles', JSON.stringify({{active:'{role}', list:['{role}'], chosen:true}}));sessionStorage.setItem('roleSession','1');"
    await pg.add_init_script(init)
    return ctx, pg, errs

async def pick_crop(pg, name):
    await pg.locator(".crop-current").first.click(); await pg.locator(".crop-search").fill(name); await pg.wait_for_timeout(300)
    await pg.get_by_role("option", name=name, exact=True).first.click()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # 1. Today: Kurnool groundnut -> each of three crops; the old price must not appear as the new crop's price
        ctx, pg, errs = await page(b, {"crop": "Groundnut", "place": "511", "qty": 100, "moneyWeeks": 12})
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(2500)
        g = await pg.locator(".price-big").inner_text(); gp = num(g)
        ok(bool(gp), f"groundnut price in Kurnool: {gp[:1]}")
        for crop in ("Paddy", "Black Gram", "Sunflower"):
            await pick_crop(pg, crop)
            for _ in range(3):   # right after the change, while loading, and when settled
                await pg.wait_for_timeout(700)
                t = await pg.locator("main").inner_text()
                head = await pg.locator(".price-big").inner_text() if await pg.locator(".price-big").count() else ""
                bad = gp and gp[0] in num(head)
                if bad: break
            ok(not bad, f"{crop}: groundnut's ₹{gp[0] if gp else '?':,} is not shown as its price: {head[:120]!r}")
            box = await pg.locator(".price-big input, .grid2 input").first.input_value() if await pg.locator(".price-big input, .grid2 input").count() else ""
            ok(not gp or box != str(round(gp[0] / 10) * 10), f"{crop}: price box not filled with groundnut's price ({box!r})")
            ok(not gp or f"{gp[0] * 100:,}".replace(",", "") not in t.replace(",", ""), f"{crop}: 100 quintals not valued at groundnut's price")
            await pick_crop(pg, "Groundnut"); await pg.wait_for_timeout(1500)
        ok(not errs, f"Today: no page errors {errs[:2]}")
        await ctx.close()

        # 2. Today: district change to one without Kurnool's groundnut price: Kurnool's price is not shown as the new place's
        ctx, pg, errs = await page(b, {"crop": "Groundnut", "place": "511", "qty": 100, "moneyWeeks": 12})
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(2500)
        await pg.evaluate("localStorage.setItem('selection', JSON.stringify({...JSON.parse(localStorage.getItem('selection')), place: '523', district: 'West Godavari'}))")
        await pg.reload(); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(2500)
        head = await pg.locator(".price-big").inner_text()
        ok("Kurnool" not in head or "not your district" in head or "Nearest mandi" in head, f"West Godavari: no Kurnool price presented as local: {head[:140]!r}")
        box = await pg.locator(".grid2 input").first.input_value() if await pg.locator(".grid2 input").count() else ""
        ok(not gp or box != str(round(gp[0] / 10) * 10) or "Kurnool" not in head, f"West Godavari: price box not left at Kurnool's price ({box!r})")
        await ctx.close()

        # 3. Mill: rice example for paddy, then Cotton -> no profit from milling cotton into rice
        ctx, pg, errs = await page(b, {"crop": "Paddy", "place": "506"}, "mill")
        await pg.goto(URL); await pg.wait_for_timeout(5000)
        if await pg.get_by_role("button", name=re.compile("Fill an example")).count():
            await pg.get_by_role("button", name=re.compile("Fill an example")).click(); await pg.wait_for_timeout(500)
        qty = pg.locator(".qty-stepper input").first
        if await qty.count(): await qty.fill("100"); await pg.wait_for_timeout(300)
        main0 = await pg.locator("main").inner_text()
        await pick_crop(pg, "Cotton"); await pg.wait_for_timeout(3000)
        main1 = await pg.locator("main").inner_text()
        rice_profit = await pg.locator(".mill-big").count()
        ok(rice_profit == 0 or "Rice" not in main1.split("My mill setup")[0], f"mill: after Paddy (rice example) -> Cotton, no rice result ({rice_profit} result boxes)")
        bl = pg.locator("input[aria-label^='Purchase price of raw material']")
        ok(await bl.count() > 0, "mill: purchase price box found")
        buy = await bl.first.input_value() if await bl.count() else "?"
        ok(buy == "", f"mill: Cotton's buying price is not paddy's ({buy!r})")
        await pick_crop(pg, "Paddy"); await pg.wait_for_timeout(3000)
        ok("Rice" in await pg.locator("main").inner_text(), "mill: back on Paddy, its own setup is still there")
        ok(not errs, f"mill: no page errors {errs[:2]}")
        await ctx.close()

        # 4. Trader: a typed buying price stays with its crop
        ctx, pg, errs = await page(b, {"crop": "Groundnut", "place": "511"}, "trader")
        await pg.goto(URL); await pg.wait_for_timeout(5000)
        await pick_crop(pg, "Paddy"); await pg.wait_for_timeout(3000)
        txt = await pg.locator("main").inner_text()
        ok(not gp or f"₹{gp[0]:,}" not in txt.split("Prices in")[0] if "Prices in" in txt else True, "trader: groundnut's price not carried into Paddy's calculation")
        ok(not errs, f"trader: no page errors {errs[:2]}")
        await ctx.close()
        await b.close()
    print("SUMMARY", sum(1 for c, _ in res if c), "of", len(res))
asyncio.run(main())
