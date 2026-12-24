"""Part 3.5C.1 on the real database (no mocks): the quantity has its own unit, independent of the price display unit;
switching units keeps the physical quantity; unknown bag weights give no money figure; every total uses the same
weight; weather follows the farmer's district; the price heading follows the quote's date; Telugu; 360 px and desktop."""
import asyncio, json, re, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "https://shreyashsp25.github.io/sell-now-or-store-andhra/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
def num(s):
    m = re.search(r"₹\s*([\d,]+(?:\.\d+)?)", s or "")
    return float(m.group(1).replace(",", "")) if m else None
def kg_of(s):
    m = re.search(r"([\d,]+(?:\.\d+)?)\s*kg", s or "")
    return float(m.group(1).replace(",", "")) if m else None

async def open_with(b, sel, lang="en", w=360):
    ctx = await b.new_context(viewport={"width": w, "height": 900}, device_scale_factor=1, is_mobile=w < 600, has_touch=w < 600)
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script(f"if(!sessionStorage.getItem('seeded')){{sessionStorage.setItem('seeded','1');localStorage.setItem('roles', JSON.stringify({{active:'farmer',list:['farmer'],chosen:true}}));sessionStorage.setItem('roleSession','1');localStorage.setItem('lang','{lang}');localStorage.setItem('selection', JSON.stringify({json.dumps(sel)}))}}")
    await pg.goto(URL); await pg.wait_for_selector(".qty-pick", timeout=60000)
    try: await pg.wait_for_function("() => /Total estimated value|మొత్తం అంచనా విలువ/.test(document.querySelector('.qty-total')?.innerText || '')", timeout=30000)
    except Exception: pass
    try: await pg.wait_for_selector(".price-big .live-line", timeout=20000)   # live prices arrive after the first paint
    except Exception: pass
    await pg.wait_for_timeout(2500)
    return ctx, pg, errs

async def total(pg): return await pg.locator(".qty-total").inner_text()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # Paddy in Eluru (LGD 748), 60 quintals, price shown per quintal
        ctx, pg, errs = await open_with(b, {"crop": "Paddy", "place": "748", "qtyBy": {"Paddy": {"n": 60, "u": "quintal"}}, "units": {"Paddy": {"u": "quintal"}}})
        t0 = await total(pg)
        pq = num(await pg.locator(".price-big .pb-v").inner_text())
        v0 = num(t0.split("\n")[-1])
        ok(kg_of(t0) == 6000, f"60 quintals = 6,000 kg: {t0!r}")
        ok(pq is not None and v0 is not None and abs(v0 - pq * 60) < 1, f"value = price x 60 quintals ({pq} x 60 = {v0})")
        # 1. price display unit only: physical quantity and value unchanged
        await pg.locator(".up-current").click(); await pg.wait_for_selector(".sheet")
        await pg.locator(".sheet .chip", has_text=re.compile(r"^bag$")).first.click()
        await pg.locator(".sheet .chip.small", has_text=re.compile(r"^80$")).first.click()
        await pg.locator(".sheet .btn-primary").click(); await pg.wait_for_timeout(500)
        t1 = await total(pg)
        ok(kg_of(t1) == 6000 and num(t1.split("\n")[-1]) == v0, f"price per 80 kg bag: quantity and value unchanged: {t1!r}")
        ok(await pg.locator(".qty-stepper input").input_value() == "60", "amount box still 60 (quintals), not reinterpreted")
        # 2. quantity unit to bags: Paddy's published 80 kg bag -> 75 bags, same 6,000 kg
        await pg.locator(".qty-pick > .qty-unit select").select_option("bag"); await pg.wait_for_timeout(400)
        ok(await pg.locator(".qty-stepper input").input_value() == "75", "60 quintals become 75 bags of 80 kg")
        t2 = await total(pg); ok(kg_of(t2) == 6000 and num(t2.split("\n")[-1]) == v0, f"same weight and value after switching: {t2!r}")
        # 3. 25 bags of 80 kg = 2,000 kg; value = price x 20 quintals
        await pg.locator(".qty-stepper input").fill("25"); await pg.wait_for_timeout(300)
        t3 = await total(pg)
        ok(kg_of(t3) == 2000 and abs(num(t3.split("\n")[-1]) - pq * 20) < 1, f"25 bags of 80 kg = 2,000 kg = price x 20: {t3!r}")
        # 4. a 50 kg bag: 25 bags x 50 = 1,250 kg (the farmer corrected the bag size; the count stays)
        await pg.locator(".qty-kg select").select_option("50"); await pg.wait_for_timeout(300)
        ok(kg_of(await total(pg)) == 1250, f"25 bags of 50 kg = 1,250 kg")
        # 5. back to kg keeps the weight
        await pg.locator(".qty-pick > .qty-unit select").select_option("kg"); await pg.wait_for_timeout(300)
        ok(await pg.locator(".qty-stepper input").input_value() == "1250", "switching to kg keeps 1,250 kg")
        # 6. crates (sacks are bags now): no known size -> no number is invented, amount waits for the weight
        await pg.locator(".qty-pick > .qty-unit select").select_option("crate"); await pg.wait_for_timeout(300)
        t6 = await total(pg)
        ok(await pg.locator(".qty-stepper input").input_value() == "" and ("Choose the weight" in t6) and "₹" not in t6, f"unknown crate weight: no amount, no money: {t6!r}")
        await pg.locator(".qty-kg select").select_option("50"); await pg.wait_for_timeout(300)
        ok(await pg.locator(".qty-stepper input").input_value() == "25" and kg_of(await total(pg)) == 1250, "after choosing 50 kg crates: 25 crates, still 1,250 kg")
        opts = await pg.locator(".qty-pick > .qty-unit select option").all_inner_texts()
        ok(opts[:4] == ["bags", "quintals", "kg", "tonnes"] and "sacks" not in opts and "gunny bags" not in opts, f"four everyday units first; sacks are bags: {opts[:6]}")
        await pg.evaluate("document.querySelectorAll('details.more-sec').forEach(d => d.open = true)")
        # 7. verdict header and best-mandi card use the farmer's words
        if await pg.locator(".verdict-patti .s").count():
            ok("25 crates of 50 kg" in await pg.locator(".verdict-patti .s").inner_text(), "advice header says '25 crates of 50 kg'")
        bm = pg.locator(".card", has_text="Best mandi")
        if await bm.count(): ok("25 crates of 50 kg" in await bm.first.inner_text(), "best-mandi card is for '25 crates of 50 kg'")
        # 8. per crop: Maize has its own quantity; Paddy's is kept
        sel = json.loads(await pg.evaluate("localStorage.getItem('selection')"))
        ok(sel["qtyBy"]["Paddy"] == {"n": 25, "u": "crate", "kg": 50} and sel["packKg"]["Paddy"].get("crate") == 50, f"remembered per crop: {sel['qtyBy']['Paddy']}")
        # 9. weather and the price heading
        wx = await pg.locator(".wx b").first.inner_text()
        ok(wx == "Weather in Eluru", f"weather for the farmer's district: {wx!r}")
        head = await pg.locator(".price-big .price-head").inner_text()
        live = await pg.locator(".price-big .live-line").inner_text() if await pg.locator(".price-big .live-line").count() else ""
        from datetime import date
        today = date.today().strftime("%-d %b")
        ok(("Today's" not in head) or (today in live), f"heading matches the quote's date: {head!r} / {live!r}")
        # 10. context list keeps the five places apart
        await pg.evaluate("document.querySelectorAll('details.more-sec').forEach(d => d.open = true)"); await pg.locator(".details-btn").click(); await pg.wait_for_timeout(400)
        dl = pg.locator(".ctx-list")
        ok(await dl.count() == 1 and await dl.get_attribute("data-place") == "748" and await dl.get_attribute("data-weather") == "West Godavari",
           f"context: place 748, weather West Godavari, forecast {await dl.get_attribute('data-forecast') if await dl.count() else None}")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"360 px no overlap {issues}")
        ok(not errs, f"no page errors {errs}")
        await ctx.close()

        # weather does not follow the crop: three crops, same district
        ctx, pg, errs = await open_with(b, {"crop": "Maize", "place": "748"})
        names = []
        for c in ["Maize", "Groundnut", "Tomato"]:
            await pg.evaluate(f"(() => {{ const s = JSON.parse(localStorage.getItem('selection')); s.crop = '{c}'; localStorage.setItem('selection', JSON.stringify(s)); dispatchEvent(new Event('selection')); }})()")
            await pg.wait_for_timeout(2500)
            await pg.evaluate("document.querySelectorAll('details.more-sec').forEach(d => d.open = true)")
            names.append(await pg.locator(".wx b").first.inner_text() if await pg.locator(".wx b").count() else "")
        ok(all(n == "Weather in Eluru" for n in names), f"weather stays in Eluru for every crop: {names}")
        await ctx.close()

        # a variety's own last price is shown in the same price unit as the rest, with the unit named
        ctx, pg, errs = await open_with(b, {"crop": "Rice", "place": "506", "varieties": {"Rice": "sona-masuri"}, "units": {"Rice": {"u": "bag", "kg": 80}}})
        await pg.wait_for_timeout(3000)
        sub = await pg.locator(".vp-sub").inner_text() if await pg.locator(".vp-sub").count() else ""
        ok("/ 80 kg bag" in sub, f"variety line in the chosen unit: {sub!r}")
        note = await pg.locator(".up-note").inner_text() if await pg.locator(".up-note").count() else ""
        ok("all Rice varieties" in note, f"converted price says it is all varieties: {note!r}")
        await ctx.close()

        # Telugu, 360 px and desktop
        for w in (360, 1280):
            ctx, pg, errs = await open_with(b, {"crop": "Paddy", "place": "748", "qtyBy": {"Paddy": {"n": 25, "u": "bag", "kg": 80}}}, "te", w)
            tt = await pg.locator("main").inner_text()
            ok("మీ దగ్గర ఎంత పంట ఉంది?" in tt and "ఒక్కో బస్తా బరువు" in tt and "మొత్తం బరువు" in tt, f"Telugu labels at {w}px")
            ok(kg_of(await total(pg)) is None and "2,000" in await total(pg), f"Telugu total shows 2,000 at {w}px")
            await pg.wait_for_timeout(2500)            # the advice stamp animates in; measure the settled page
            issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu {w}px no overlap {issues}")
            await pg.screenshot(path=f"qty_te_{w}.png", full_page=False)
            ok(not errs, f"no page errors {errs}")
            await ctx.close()
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
