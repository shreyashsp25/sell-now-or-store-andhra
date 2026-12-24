"""Prompt 1: every crop gets the decision tools; Wheat in Eluru / Bhimadole gets a tested outlook from another state's
prices, labelled as not local, with break-even and what-if sums. Real data (no mocks). EN + TE, 360 px + desktop."""
import asyncio, json, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "https://shreyashsp25.github.io/sell-now-or-store-andhra/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)

async def open_with(b, sel, lang="en", w=360):
    ctx = await b.new_context(viewport={"width": w, "height": 900}, device_scale_factor=1, is_mobile=w < 600, has_touch=w < 600)
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script(f"if(!sessionStorage.getItem('seeded')){{sessionStorage.setItem('seeded','1');localStorage.setItem('lang','{lang}');localStorage.setItem('selection', JSON.stringify({json.dumps(sel)}))}}")
    await pg.goto(URL); await pg.wait_for_selector(".qty-pick", timeout=60000)
    try: await pg.wait_for_selector(".outlook", timeout=30000)
    except Exception: pass
    await pg.wait_for_timeout(2500)
    return ctx, pg, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        wheat = {"crop": "Wheat", "place": "748", "markets": {"748": "bimadol-748-yard"}, "qtyBy": {"Wheat": {"n": 25, "u": "bag", "kg": 50}}, "moneyWeeks": 8}
        ctx, pg, errs = await open_with(b, wheat)
        inp = await pg.locator(".inputs").inner_text()
        ok("Bhimadole" in inp and "Eluru" in inp, "Eluru district and Bhimadole mandi chosen")
        inp = await pg.locator("main").inner_text()   # storage and money timing now sit under "Storage and payment options" (opened by seed.py)
        ok(await pg.locator(".qty-pick").count() == 1, "Wheat: quantity selector shown")
        ok("Where will you store it?" in inp and "When do you need the money?" in inp, "Wheat: storage and money-timing inputs shown")
        card = pg.locator(".outlook")
        ok(await card.count() == 1, "Wheat: price outlook card shown")
        if await card.count():
            where = pg.locator(".ol-where[data-level]")   # the summary line repeats "where" for reading; the tagged one carries the level
            lvl = await where.get_attribute("data-level") if await where.count() else None
            txt = await card.inner_text()
            ok(lvl in ("2", "3") and "Not a local forecast" in txt, f"outlook is from another state / all-India and says it is not local (level {lvl}): {txt[:120]!r}")
            hs = [await x.get_attribute("data-h") for x in await pg.locator(".ol-list li").all()]
            ok(len(hs) >= 1 and set(hs) <= {"1", "3", "7", "14", "30", "60", "90"}, f"only tested horizons listed: {hs}")
            ok(await pg.locator(".ol-break li").count() == 3, "break-even for 1, 2 and 3 months")
            ok(await pg.locator(".whatif tr").count() == 3, "what-if: price falls 10%, same, rises 10% (for 25 bags of 50 kg)")
            ok(re.search(r"If the price (falls|rises) to ₹[\d,]+", txt) is not None and "Compared with selling today" in txt, "what-if wording in rupees (not %)")
        weather = await pg.locator(".wx b").first.inner_text() if await pg.locator(".wx b").count() else ""
        ok(weather == "Weather in Eluru", f"weather stays in Eluru: {weather!r}")
        # quantity regression: 25 bags of 50 kg = 1,250 kg
        ok("1,250 kg" in await pg.locator(".qty-total").inner_text(), "quantity: 25 bags of 50 kg = 1,250 kg")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Wheat 360 px no overlap {issues}")
        ok(not errs, f"no page errors {errs}")
        await pg.screenshot(path="wheat_eluru_outlook.png", full_page=True)
        await ctx.close()
        # crop picker: no more blanket "Prices only" tags
        ctx, pg, errs = await open_with(b, wheat)
        await pg.locator(".crop-current, .picker button").first.click(); await pg.wait_for_timeout(800)
        tags = await pg.locator(".tile-tag").all_inner_texts()
        # the simplified crop sheet (farmer UX corrections) shows only icon + name: no tags at all, so never "Prices only"
        ok("Prices only" not in tags, f"picker: no blanket 'Prices only' tags ({sorted(set(tags))})")
        await ctx.close()
        # a crop with its own model: only the 1- and 3-day outlooks are added
        ctx, pg, errs = await open_with(b, {"crop": "Paddy", "place": "748"})
        hs = [await x.get_attribute("data-h") for x in await pg.locator(".ol-list li").all()]
        ok(set(hs) <= {"1", "3"}, f"Paddy (own model): outlook adds only 1 and 3 days: {hs}")
        ok(await pg.locator(".ol-break").count() == 0, "Paddy: no second break-even block (its own advice has one)")
        await ctx.close()
        # Telugu, 360 px and desktop
        for w in (360, 1280):
            ctx, pg, errs = await open_with(b, wheat, "te", w)
            txt = await pg.locator(".outlook").inner_text() if await pg.locator(".outlook").count() else ""
            ok("ధర అంచనా" in txt and "స్థానిక అంచనా కాదు" in txt, f"Telugu outlook at {w}px")
            issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu {w}px no overlap {issues}")
            ok(not errs, f"no page errors {errs}")
            await ctx.close()
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
if __name__ == "__main__":
    asyncio.run(main())
