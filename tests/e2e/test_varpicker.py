"""Variety selector on Today: one line, opens a list with search, "I don't know my variety", favourites, recent;
every variety stays listed (also without a price); the price card names the kind of price. variety_status is mocked."""
import asyncio, json, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
STATUS = [{"variety_key": "adt36", "last_date": "2019-03-04", "last_modal": 1450, "last_market": "Tenali", "last_district": "Guntur", "n_obs": 40,
           "ref_state": None, "ref_market": None, "ref_date": None, "ref_modal": None, "recovery": "last price only"},
          {"variety_key": "py01", "last_date": None, "last_modal": None, "last_market": None, "last_district": None, "n_obs": 0,
           "ref_state": "Telangana", "ref_market": "Warangal", "ref_date": "2026-12-12", "ref_modal": 2650, "recovery": "nearby state price"}]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        await ctx.route("**/rpc/variety_status", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(STATUS)))
        async def no_adt(route):   # the test is about varieties WITHOUT a recent price: remove real ADT 36 / PY 01 quotes
            resp = await route.fetch(); rows = await resp.json()
            rows = [x for x in rows if not re.match(r"\s*(adt|py)[-. ]*(36|0?1)\b", str(x.get("variety", "")), re.I)] if isinstance(rows, list) else rows
            await route.fulfill(response=resp, body=json.dumps(rows))
        await ctx.route(re.compile(r".*/rest/v1/mandi_prices_clean\?.*"), no_adt)
        async def no_adt_rpc(route):   # the same through crop_quotes() (rows are arrays: [date, market, district, variety, ...])
            resp = await route.fetch(); rows = await resp.json()
            rows = [x for x in rows if not re.match(r"\s*(adt|py)[-. ]*(36|0?1)\b", str(x[3] or ""), re.I)] if isinstance(rows, list) else rows
            await route.fulfill(response=resp, body=json.dumps(rows))
        await ctx.route("**/rpc/crop_quotes", no_adt_rpc)
        DISC = {"best": "F", "quotes": [{"level": "F", "kind": "last", "date": "2019-03-04", "window": "older", "modal": 1450, "markets": ["Tenali"],
                "districts": ["Guntur"], "n_markets": 1, "state": "Andhra Pradesh", "source": "agmarknet_archive", "scope": "variety", "unit": "quintal"}]}
        await ctx.route("**/rpc/price_discovery", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(DISC)))
        pg = await ctx.new_page(); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'Guntur'}))}")
        await pg.goto(URL); await pg.wait_for_selector(".vp-current", timeout=60000); await pg.wait_for_timeout(2500)
        vc = await pg.locator(".vp-current").inner_text()
        ok("I don't know my variety" in vc or "Variety: any" in vc, f"starts as 'I don't know my variety' (short 'Variety: any' when folded): {vc!r}")
        await pg.locator(".vp-current").click(); await pg.wait_for_selector(".sheet")
        try: await pg.wait_for_function("() => (document.querySelector('.sheet')?.innerText || '').includes('other state: Telangana')", timeout=20000)   # status arrives after the list
        except Exception: pass
        n_all = await pg.locator(".sheet .vp-row").count()
        ok(n_all >= 20, f"every paddy variety listed, with or without a price: {n_all}")
        t = await pg.locator(".sheet").inner_text()
        ok("no price yet" not in t and "Varieties with no price in the last year" in t, "varieties with no price (or only one older than a year) are folded away")
        await pg.locator(".sheet summary", has_text="no price in the last year").click(); await pg.wait_for_timeout(300)
        t = await pg.locator(".sheet").inner_text()
        ok("no price yet" in t, "folded varieties open on tap and say they have no price")
        ok("last price of this variety" in t and "this variety, other state: Telangana" in t, "last price and other-state price labelled separately")
        await pg.locator(".sheet .var-search").fill("adt"); await pg.wait_for_timeout(300)
        rows = await pg.locator(".sheet .vp-row").all_inner_texts()
        ok(len(rows) >= 1 and all("ADT" in r.upper() for r in rows), f"search: {rows[:3]}")
        await pg.locator(".sheet .vp-row .vp-fav").first.click()
        await pg.locator(".sheet .vp-row .vp-main").first.click(); await pg.wait_for_timeout(800)
        cur = await pg.locator(".vp-current").inner_text()
        ok("ADT 36" in cur, f"picked: {cur}")
        card = await pg.locator(".tier-box").inner_text()
        # Part 3.5C: a 2019 quote is history, not the answer: "unavailable", with the dated quote folded away.
        ok("Price currently unavailable" in card and "Tenali" not in card and "Showing the price of all Paddy varieties" in card,
           f"price card: a 2019 price is not shown as the answer, general price apart: {card[:240]!r}")
        await pg.locator(".finder details.finder-old summary").click(); await pg.wait_for_timeout(200)
        old = await pg.locator(".finder details.finder-old").inner_text()
        ok("Last price ever reported" in old and "Tenali" in old and "2019" in old, f"old quote still reachable, labelled and dated: {old[:160]!r}")
        ok(await pg.locator(".finder[data-level='F']").count() == 1, "price finder says which level it found (F: historical)")
        await pg.locator(".vp-current").click(); await pg.wait_for_selector(".sheet")
        t2 = await pg.locator(".sheet").inner_text()
        ok("Favourites" in t2, "favourite listed at the top")
        await pg.locator(".sheet .vp-dk").click(); await pg.wait_for_timeout(500)
        vc = await pg.locator(".vp-current").inner_text()
        ok(("I don't know my variety" in vc or "Variety: any" in vc) and await pg.locator(".tier-box").count() == 0, "'I don't know' goes back to the general price")
        await pg.locator(".vp-current").click(); await pg.wait_for_selector(".sheet")
        await pg.locator(".sheet .var-search").fill("IR 64"); await pg.wait_for_timeout(300)
        await pg.locator(".sheet .vp-row .vp-main").first.click(); await pg.wait_for_timeout(500)
        await pg.locator(".vp-current").click(); await pg.wait_for_selector(".sheet")
        ok("Chosen recently" in await pg.locator(".sheet").inner_text(), "recently chosen list")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        ok(await pg.locator(".sheet").count() == 0, "Escape closes")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
        compact = await pg.locator(".inputs.compact").count() > 0   # a returning farmer's pickers are one short line (the word "Variety" is hidden there)
        vc = await pg.locator(".vp-current").inner_text()
        ok(("రకం" in vc or compact) and "ఐఆర్ 64" in vc, f"Telugu, variety kept on language switch: {vc!r}")
        await pg.locator(".vp-current").click(); await pg.wait_for_selector(".sheet"); await pg.wait_for_timeout(400)
        await pg.screenshot(path="varpicker_te.png")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu sheet no overlap {issues}")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
