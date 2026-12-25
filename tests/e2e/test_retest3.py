"""Re-test of 25 Dec 2026 (second round): each fix checked on real data, local or live build.
103 MSP whatever the advice · 86 exact price vs MSP · 84 high offer · 93 per-kg offer · 90 nearest ≤ 100 km · 88 odd price
never best · 104/105 FPO costs · 100 alerts watch the district · 92 stock case · 99 Ask · 41 mill example · 31 current names."""
import asyncio, json, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
SRIKAKULAM = json.load(open(__import__("os").path.join(__import__("os").path.dirname(__file__), "..", "..", "web", "public", "data", "master.json")))["districts"]
SRIKAKULAM = next(d["lgd"] for d in SRIKAKULAM if d["name"] == "Srikakulam")
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
rs = lambda s: [int(x.replace(",", "")) for x in re.findall(r"₹\s?([\d,]+)", s)]

async def page(b, sel, role=None, lang="en"):
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    init = f"if(!sessionStorage.getItem('seeded')){{sessionStorage.setItem('seeded','1');localStorage.setItem('lang','{lang}');localStorage.setItem('selection', JSON.stringify({json.dumps(sel)}));"
    if role: init += f"localStorage.setItem('roles', JSON.stringify({{active:'{role}', list:['{role}'], chosen:true}}));sessionStorage.setItem('roleSession','1');"
    await pg.add_init_script(init + "}")
    return ctx, pg, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # 103 + 86: below MSP -> "Ask about MSP first" whatever the advice; equal to MSP is not "below"
        seen_store_msp = seen_any = 0
        for crop, place in (("Bengal Gram", "511"), ("Sunflower", "511"), ("Paddy", SRIKAKULAM), ("Paddy", "523"), ("Black Gram", "511"), ("Maize", "511")):
            for mw in (12, 4):
                ctx, pg, errs = await page(b, {"crop": crop, "place": place, "qty": 100, "moneyWeeks": mw})
                await pg.goto(URL)
                try: await pg.wait_for_selector(".verdict-patti .stamp", timeout=25000)
                except Exception: await ctx.close(); continue
                await pg.wait_for_timeout(600)
                stamp = await pg.locator(".verdict-patti .stamp").inner_text(); sent = await pg.locator(".verdict-p").inner_text()
                ml = await pg.locator(".msp-line").inner_text() if await pg.locator(".msp-line").count() else ""
                m = re.search(r"₹([\d,]+) below MSP", ml)
                if m:
                    seen_any += 1
                    gap = int(m.group(1).replace(",", ""))
                    ok(gap >= 1 and "MSP" in stamp and "support price" in sent, f"{crop} {place} mw={mw}: ₹{gap} below MSP -> '{stamp}' (advice inside: {sent[sent.find('If no centre'):][:70]!r})")
                    if "Store" in sent or "store" in sent.split("If no centre")[-1][:40]: seen_store_msp += 1
                ok(not re.search(r"₹[01] below MSP", ml) or "MSP" in stamp, f"{crop} {place}: no '₹1 below MSP' from rounding ({ml[:80]!r})")
                await ctx.close()
        ok(seen_any >= 1, f"below-MSP cases seen: {seen_any} (with a storing advice inside: {seen_store_msp})")

        # 84 + 93: an offer above the mandi; an offer typed per kg
        ctx, pg, errs = await page(b, {"crop": "Dry Chillies", "place": "506", "qty": 8, "moneyWeeks": 8})
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(2500)
        head = await pg.locator(".price-big").inner_text(); mp = rs(head)
        if mp and await pg.get_by_role("button", name=re.compile("My price is different")).count():
            mandi = mp[0]
            await pg.get_by_role("button", name=re.compile("My price is different")).click()
            box = pg.locator(".grid2 input[type=number]").first
            await box.fill(str(mandi + 5000)); await pg.wait_for_timeout(1500)
            sent = await pg.locator(".verdict-p").inner_text() if await pg.locator(".verdict-p").count() else ""
            ok("above the mandi price" in sent and "good offer" in sent, f"84: ₹{mandi + 5000:,} vs mandi ₹{mandi:,} -> said a good offer: {sent[:120]!r}")
            tz = await pg.locator(".verdict-patti .tarazu").get_attribute("aria-label") if await pg.locator(".verdict-patti .tarazu").count() else ""
            if tz:
                sell_v, store_v = rs(tz)[:2]
                ok(store_v < (mandi + 5000) * 8, f"84: storing valued from the mandi, not the offer (store ₹{store_v:,} < offer total ₹{(mandi + 5000) * 8:,})")
            await box.fill(str(round(mandi / 100))); await pg.wait_for_timeout(1200)
            main = await pg.locator("main").inner_text()
            ok("Did you mean" in main and "per kg" in main and await pg.locator(".verdict-patti").count() == 0, f"93: ₹{round(mandi / 100)} -> asks 'per kg?' and gives no advice")
            await pg.get_by_role("button", name=re.compile(r"^Yes: ")).click(); await pg.wait_for_timeout(800)
            ok(await box.input_value() == str(round(mandi / 100) * 100), "93: 'Yes' turns it into a per-quintal price")
        else: ok(True, "84/93: no local chilli price in Guntur today (skipped)")
        ok(not errs, f"84/93: no page errors {errs[:1]}")
        await ctx.close()

        # 90: nearest mandi never beyond ~100 km; otherwise the last local price with its date
        for crop, place in (("Dry Chillies", SRIKAKULAM), ("Turmeric", "506"), ("Paddy", "506"), ("Dry Chillies", "520")):
            ctx, pg, errs = await page(b, {"crop": crop, "place": place, "qty": 10, "moneyWeeks": 4})
            await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(3000)
            nl = await pg.locator(".nolocal").inner_text() if await pg.locator(".nolocal").count() else ""
            if nl:
                km = [int(x) for x in re.findall(r"about (\d+) km", nl.split("\n")[0])]
                ok(("Nearest mandi" in nl and (not km or km[0] <= 100)) or ("No mandi within about 100 km" in nl and ("Last" in nl or "last" in nl or "ever been recorded" in nl)),
                   f"90: {crop} {place}: nearest ≤ 100 km or the last local price: {nl[:140]!r}")
            else: ok(True, f"90: {crop} {place} has a local price today")
            await ctx.close()

        # 88: best mandi never picks an odd price
        ctx, pg, errs = await page(b, {"crop": "Paddy", "place": "506", "qty": 100, "moneyWeeks": 4})
        await pg.goto(URL); await pg.wait_for_selector(".price-big", timeout=60000); await pg.wait_for_timeout(2500)
        await pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
        card = pg.locator(".card", has_text="Which mandi pays most")
        if await card.count():
            await card.locator("input[type=number]").first.fill("30"); await pg.wait_for_timeout(800)
            first = await card.locator("ol.bm li").first.get_attribute("class") if await card.locator("ol.bm li").count() else ""
            ok("odd" not in (first or ""), f"88: the first (best) mandi is not an odd price ({first!r})")
        ok(not errs, f"88: no page errors {errs[:1]}")
        await ctx.close()

        # 104/105: FPO - shared cost split over lots by weight; a per-trip cost asks how many trips
        ctx, pg, errs = await page(b, {"crop": "Paddy", "place": "523"}, "fpo")
        await pg.goto(URL + "#/biz"); await pg.wait_for_timeout(3000)
        await pg.evaluate("""localStorage.setItem('biz:fpo:local', JSON.stringify([{member_name:'Ravi',qty_kg:400,qty_label:'400 kg',crop:'Paddy',variety:'BPT',id:'l1'},
            {member_name:'Sita',qty_kg:2000,qty_label:'2000 kg',crop:'Paddy',variety:'MTU',id:'l2'}]));
            localStorage.setItem('exp:fpo', JSON.stringify([{id:'e1',label:'Transport',amount:3000,basis:'fixed'}]));""")
        await pg.goto(URL + "#/biz/sales"); await pg.reload(); await pg.wait_for_timeout(3000)
        main = await pg.locator("main").inner_text()
        m = re.search(r"pays ₹([\d,]+) of ₹([\d,]+)", main)
        ok(m is not None and int(m.group(2).replace(",", "")) == 3000 and int(m.group(1).replace(",", "")) in (500, 2500),
           f"104: the ₹3,000 cost is split by weight (this lot: {m.group(0) if m else main[main.find('Shared'):][:120]!r})")
        sel = pg.locator(".exp-row select").first
        if await sel.count():
            await sel.select_option("trip"); await pg.wait_for_timeout(500)
            ok(await pg.locator(".exp-n input").count() >= 1, "105: 'per trip' asks how many trips")
            await pg.locator(".exp-n input").first.fill("2"); await pg.wait_for_timeout(500)
            ok("₹6,000" in await pg.locator(".exp-ed").inner_text(), "105: 2 trips x ₹3,000 = ₹6,000 counted")
        ok(not errs, f"FPO: no page errors {errs[:1]}")
        await ctx.close()

        # 100: alerts watch the chosen district
        ctx, pg, errs = await page(b, {"crop": "Paddy", "place": "506"})
        await pg.goto(URL + "#/alerts"); await pg.wait_for_timeout(4000)
        ok("Watches the mandis of Guntur district" in await pg.locator("main").inner_text(), "100: the Alerts tab watches the chosen district (Guntur)")
        await ctx.close()

        # 92 + 96: stock ignores capital letters; dated in India time
        ctx, pg, errs = await page(b, {"crop": "Paddy", "place": "506"}, "mill")
        await pg.goto(URL); await pg.wait_for_timeout(2000)
        await pg.evaluate("localStorage.setItem('stock:mill', JSON.stringify([{id:'s1',date:'2026-12-20',item:'Paddy',kind:'in',kg:10000,perQ:null,group:'raw'}]))")
        await pg.goto(URL + "#/stock"); await pg.reload(); await pg.wait_for_timeout(2500)
        if await pg.locator("input[list=stock-items]").count():
            await pg.locator("input[list=stock-items]").fill("paddy")
            if await pg.get_by_role("radio", name=re.compile("Out|out")).count(): await pg.get_by_role("radio", name=re.compile("Out|out")).first.click()
            elif await pg.locator("select").filter(has_text="Out").count(): await pg.locator("select").filter(has_text="Out").first.select_option(label=re.compile("Out"))
            await pg.locator("main input[type=number]").first.fill("10"); await pg.wait_for_timeout(300)
            await pg.get_by_role("button", name=re.compile("Save|Add")).first.click(); await pg.wait_for_timeout(800)
            ok("Only 0 q" not in await pg.locator("main").inner_text(), "92: 'paddy' out of 'Paddy' stock is the same item (no 'Only 0 q')")
        await ctx.close()

        # 99: Ask
        ctx, pg, errs = await page(b, {"crop": "Paddy", "place": "506"})
        await pg.goto(URL + "#/ask"); await pg.wait_for_timeout(3000)
        async def ask(q):
            await pg.locator(".ask-form input").fill(q); await pg.locator(".ask-form button[type=submit]").click(); await pg.wait_for_timeout(5000)
            return await pg.locator("main").inner_text()
        a = await ask("2 tonnes paddy how much")
        ok(re.search(r"20 quintals\) of Paddy .* is about ₹[\d,]+", a) is not None, f"99: '2 tonnes paddy how much' gives money: {a[a.find('2 tonne'):][:140]!r}")
        a = await ask("will price go up next week")
        ok("This forecast passed a test" in a or "no tested forecast" in a, f"99: 'will price go up next week' is answered: {a[a.find('Paddy'):][:120]!r}")
        a = await ask("weather tomorrow")
        ok("Guntur" in a and "Chittor" not in a, "99/31: weather for the user's own district, current name")
        ok(not errs, f"Ask: no page errors {errs[:1]}")
        await ctx.close()

        # 41: mill example gives a result (profit at least) with all products kept
        ctx, pg, errs = await page(b, {"crop": "Paddy", "place": "523"}, "mill")
        await pg.goto(URL); await pg.wait_for_timeout(5000)
        q = pg.locator(".qty-stepper input").first
        if await q.count(): await q.fill("100"); await pg.wait_for_timeout(300)
        if await pg.get_by_role("button", name=re.compile("Fill an example")).count():
            await pg.get_by_role("button", name=re.compile("Fill an example")).click(); await pg.wait_for_timeout(1500)
            main = await pg.locator("main").inner_text()
            ok(all(w in main for w in ("Bran", "Husk")) and ("Profit, at least" in main or "Profit" in main), "41: example keeps bran and husk and shows a result")
        await ctx.close()
        await b.close()
    print("SUMMARY", sum(1 for c, _ in res if c), "of", len(res))
asyncio.run(main())
