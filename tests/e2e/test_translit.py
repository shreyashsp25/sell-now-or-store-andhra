import asyncio, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 360, "height": 780})
        await pg.add_init_script("localStorage.setItem('lang','en');if(!localStorage.getItem('selection'))localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'West Godavari'}))")
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000)
        btn = pg.locator(".crop-current").first
        if await pg.locator(".crop-search").count() == 0: await btn.click(); await pg.wait_for_timeout(500)
        await pg.locator(".crop-search").fill("verusenaga"); await pg.wait_for_timeout(400)
        txt = await pg.locator(".picker").inner_text()
        print("PASS" if "Groundnut" in txt and "Cotton" not in txt else "FAIL", "verusenaga finds Groundnut only:", txt[:150].replace("\n"," | "))
        await b.close()
asyncio.run(main())
