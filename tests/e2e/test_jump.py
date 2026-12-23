import asyncio, json, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 360, "height": 780}); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Tomato', district:'Chittor'}))}")
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(2500)
        al = pg.locator(".card", has=pg.locator("h2", has_text="Price alert"))
        await al.get_by_role("button", name="Sudden change").click()
        await al.locator("input").fill("1"); await al.get_by_role("button", name=re.compile("Set alert")).click(); await pg.wait_for_timeout(300)
        ok("between 3 and 100" in await al.inner_text(), "1% refused")
        await al.locator("input").fill("3"); await al.get_by_role("button", name=re.compile("Set alert")).click(); await pg.wait_for_timeout(500)
        st = await pg.evaluate("JSON.parse(localStorage.getItem('priceAlerts')||'[]')")
        ok(len(st) == 1 and st[0]["direction"] == "jump" and st[0]["target_rs_q"] == 3, f"jump alert kept as %: {st}")
        ok("Moves 3% or more in a week" in await al.inner_text(), "listed in words")
        await pg.reload(); await pg.wait_for_timeout(7000)
        hits = await pg.locator(".al-hit").all_inner_texts()
        ok(all(re.search(r"(rose|fell) \d+\.\d% in about a week", h) for h in hits), f"any hit says the % move: {hits}")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
