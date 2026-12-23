"""Commodities without a recent mandi report stay in the app: searchable, choosable, with their last reported prices dated."""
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
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'Guntur'}))}")
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000)
        n = await pg.evaluate("fetch('data/index.json').then(r=>r.json()).then(d=>d.crops.length)")
        ok(n >= 140, f"catalogue commodities in the app: {n}")
        await pg.locator(".crop-current").first.click(); await pg.wait_for_timeout(400)
        for q, want in [("apple", "Apple"), ("jeedipappu", "Cashew Kernel"), ("Kanakambaram", "Kanakambaram"), ("isabgol", "Isabgol")]:
            await pg.locator(".crop-search").fill(q); await pg.wait_for_timeout(300)
            txt = await pg.locator(".picker").inner_text()
            ok(want in txt, f"search '{q}' finds {want}")
        await pg.locator(".crop-search").fill("apple"); await pg.wait_for_timeout(300)
        await pg.locator(".picker").get_by_text("Apple", exact=True).first.click(); await pg.wait_for_timeout(2500)
        t = await pg.locator("main").inner_text()
        ok("Last reported prices (old, for reference)" in t, "no recent price: last reported prices shown")
        ok(re.search(r"₹[\d,]+", t) is not None and "not today's price" in t, "dated and marked as not today's price")
        ok("No mandi has reported a price for Apple" in t, "says there is no recent price")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
        ok("చివరిగా చెప్పిన ధరలు" in await pg.locator("main").inner_text(), "Telugu")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu no overlap {issues}")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
