import asyncio, json, sys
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
        rows = [{"district": "Kurnool", "market": "Adoni", "unit": "bag", "net_kg": 75, "n": 3}, {"district": "Guntur", "market": "", "unit": "bag", "net_kg": 70, "n": 2}]
        await pg.route("**/rpc/unit_sizes", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(rows)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Groundnut', district:'Kurnool'}))}")   # a crop with a recent Kurnool price
        await pg.goto(URL); await pg.wait_for_selector(".up-current", timeout=60000); await pg.wait_for_timeout(1500)
        await choose_unit(pg, "bag", close=False)
        chips = await pg.locator(".unit-told .chip").all_inner_texts()
        ok(len(chips) == 2 and "Adoni" in chips[0], f"reported sizes shown, own district first: {chips}")
        await pg.locator(".unit-told .chip").first.click(); await pg.wait_for_timeout(300)
        ok(await pg.locator(".unit-kg input").input_value() == "75", "tapping a size fills 75 kg")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"sheet: no overlap {issues}")
        await pg.locator(".sheet").get_by_role("button", name="Done").click(); await pg.wait_for_timeout(300)
        ok("75 kg bag" in await pg.locator(".pb-v").inner_text(), "price shown per 75 kg bag")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(700)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu no overlap {issues}")
        await pg.locator(".up-current").first.click(); await pg.wait_for_timeout(400)
        ok("రైతులు చెప్పిన" in await pg.locator(".sheet .unit-told").inner_text(), "Telugu label")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
