"""Storage buttons show each crop's own loss (not paddy's for every crop)."""
import asyncio, json, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
EXPECT = {"Paddy": "0.13%", "Red Gram": "0.26%", "Groundnut": "0.028%", "Cashew": "0.007%", "Black Gram": "0.19%"}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for crop, want in EXPECT.items():
            ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True)
            pg = await ctx.new_page(); await pg.add_init_script("localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'%s', district:'West Godavari'}))" % crop)
            await pg.goto(URL); await pg.wait_for_selector(".choice", timeout=60000); await pg.wait_for_timeout(800)   # storage choices (under "Storage and payment options") show with or without a local price
            first = await pg.locator(".choice").first.inner_text()
            ok(f"loses {want}" in first, f"{crop}: button says {first.splitlines()[-1]!r}")
            iss = await pg.evaluate(open("audit.js").read()); ok(not iss, f"{crop}: no overlap {iss}")
            await ctx.close()
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
