"""Measurement system: compact unit button + sheet, package presets, custom weight, never-guess, working lines,
per-crop memory, sourced package rule (mocked unit_rules), owner's conversion examples in the calculator, gross/tare/cut,
Telugu, 360 px layout, coconut (no conversion)."""
import asyncio, json, re, sys
from playwright.async_api import async_playwright
from unitpick import choose_unit, open_units
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
num = lambda s: float(re.sub(r"[^0-9.]", "", s.replace(",", "")) or 0)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        # test-only mock: one state-wide tomato crate rule with a source (the real table holds market-level rules)
        rule = [{"commodity": "Tomato", "unit": "crate", "net_kg": 25, "pieces": None, "district": None, "market": None, "variety_key": None,
                 "valid_from": "2024-01-01", "valid_to": None, "verified": True, "source": "TEST SOURCE", "source_url": None}]
        await pg.route(re.compile(r".*/rest/v1/unit_rules\?.*commodity=eq\.Tomato.*"), lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(rule)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Paddy', district:'Kurnool'}))}")
        await pg.goto(URL); await pg.wait_for_selector(".up-current", timeout=60000)
        try: await pg.wait_for_selector(".price-big .live-line", timeout=15000)
        except Exception: pass
        await pg.wait_for_timeout(1500)
        q = num((await pg.locator(".pb-v").inner_text()).split("per")[0])
        ok(q > 500, f"price per quintal shown: {q}")
        btn = await pg.locator(".up-current").inner_text()
        ok("quintal" in btn and num(btn.split("₹")[-1]) == q, f"unit button shows unit and price: {btn!r}")
        ok(await pg.locator(".inputs .up-current").count() == 1, "unit sits with crop and variety (Crop / Variety / Unit)")
        sh = await open_units(pg)
        await sh.get_by_role("radio", name="bag", exact=True).click(); await pg.wait_for_timeout(300)
        sizes = [int(x) for x in await sh.locator(".unit-chips[aria-label^='One holds'] .chip").all_inner_texts()]
        ok(sizes == [20, 25, 30, 40, 45, 50, 60, 65, 70, 75, 80, 90, 100], f"13 preset package weights: {sizes}")
        ok(await sh.locator(".unit-kg input").input_value() == "80", "paddy bag starts at the sourced 80 kg")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"sheet no overlap {issues}")
        await sh.get_by_role("radio", name="75", exact=True).click(); await pg.wait_for_timeout(300)
        ok(await sh.locator(".unit-kg input").input_value() == "75", "preset 75 fills the weight")
        await sh.locator(".unit-kg input").fill("45.5"); await pg.wait_for_timeout(300)
        await sh.get_by_role("button", name="Done").click(); await pg.wait_for_timeout(300)
        b45 = num((await pg.locator(".pb-v").inner_text()).split("per")[0])
        ok(abs(b45 - q * 0.455) <= 1, f"custom 45.5 kg bag: {b45}")
        await choose_unit(pg, "bag", 80)
        bag = num((await pg.locator(".pb-v").inner_text()).split("per")[0])
        ok(abs(bag - q * 0.8) <= 1, f"price per 80 kg bag = 0.8 x quintal: {bag} vs {q}")
        ok("80 kg bag" in await pg.locator(".up-current").inner_text(), "button names the weight in use")
        # working lines
        w = pg.locator(".up-work"); await w.locator("summary").click(); await pg.wait_for_timeout(200)
        wt = await w.inner_text()
        ok("per quintal" in wt and "÷ 100 kg" in wt and "× 80 kg" in wt and "as you chose" in wt, f"working shown on request: {wt[:200]!r}")
        # never guess: empty weight
        sh = await open_units(pg); await sh.locator(".unit-kg input").fill(""); await pg.wait_for_timeout(300)
        ok(await sh.get_by_role("button", name="Done").is_disabled(), "no weight: Done is disabled")
        ok("we do not guess" in await pg.locator(".unit-pick").inner_text(), "no weight: asks for it instead of guessing")
        await sh.locator(".unit-kg input").fill("80"); await sh.get_by_role("button", name="Done").click(); await pg.wait_for_timeout(300)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Today no overlap {issues}")
        # remembered per crop
        await pg.reload(); await pg.wait_for_selector(".up-current", timeout=60000); await pg.wait_for_timeout(1500)
        ok("80 kg bag" in await pg.locator(".up-current").inner_text(), "paddy unit remembered after reload")
        # earnings: owner's examples
        await pg.goto(URL.rstrip("/") + "/#/calc?p=3000"); await pg.wait_for_selector(".calc-result", timeout=30000); await pg.wait_for_timeout(800)
        for unit, kg, want in [("bag", 50, 1500), ("bag", 75, 2250), ("bag", 80, 2400), ("tonne", None, 30000), ("kg", None, 30), ("quintal", None, 3000)]:
            await choose_unit(pg, unit, kg); await pg.wait_for_timeout(300)
            v = num(await pg.locator(".calc input").first.input_value())
            ok(abs(v - want) < 0.01, f"Rs 3,000/q = Rs {want:,} per {str(kg) + ' kg ' if kg else ''}{unit}: {v}")
        await choose_unit(pg, "bag", 80)
        await pg.locator(".calc input").first.fill("2400")
        await pg.get_by_label("Number of bags / crates").fill("25"); await pg.wait_for_timeout(400)
        r = await pg.locator(".calc-result").inner_text()
        ok("2,000 kg" in r and "20 quintals" in r and "2 tonnes" in r, f"25 x 80 kg = 2,000 kg = 20 q = 2 t: {r[:90]!r}")
        ok("₹30" in r and "₹60,000" in r, "Rs 30/kg and Rs 60,000 for the crop")
        await pg.get_by_label("Transport (₹)").fill("1500"); await pg.get_by_label("Commission (%)").fill("2"); await pg.wait_for_timeout(400)
        r = await pg.locator(".calc-result").inner_text()
        ok("₹1,200" in r and "₹57,300" in r, f"commission 2% = 1,200; left 57,300: {r[-160:]!r}")
        await pg.get_by_role("button", name="I know the weighed weight and the empty bag").click()
        await pg.get_by_label("Weighed kg (with bag)").fill("82"); await pg.get_by_label("Empty bag kg").fill("1")
        await pg.get_by_label("Cut per bag (kg)").fill("1"); await pg.wait_for_timeout(400)
        ok("= 80 kg" in await pg.locator(".calc-line").inner_text(), "82 kg gross - 1 kg bag - 1 kg cut = 80 kg net")
        await pg.get_by_label("Empty bag kg").fill("90"); await pg.wait_for_timeout(300)
        ok("does not add up" in await pg.locator(".calc-result").inner_text(), "empty bag heavier than full: refused, no wrong total")
        await pg.get_by_label("Empty bag kg").fill("1"); await pg.wait_for_timeout(300)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"calculator no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
        tt = await pg.locator(".calc-result").inner_text()
        ok("ఖర్చులు పోగా మిగిలిన మొత్తం" in tt and "₹57,300" in tt, "Telugu keeps every number")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu calculator no overlap {issues}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(500)
        # tomato: crate with a sourced rule starts at the rule's weight and names the source
        await pg.evaluate("localStorage.setItem('selection', JSON.stringify({crop:'Tomato', district:'Chittoor'}))"); await pg.goto(URL)
        await pg.wait_for_selector(".up-current", timeout=60000); await pg.wait_for_timeout(1500)
        sh = await open_units(pg)
        await sh.get_by_role("radio", name="crate", exact=True).click(); await pg.wait_for_timeout(300)
        ok(await sh.locator(".unit-kg input").input_value() == "25", "tomato crate starts at the sourced rule's 25 kg")
        ok("Usual at AP: 25 kg crate" in await sh.inner_text(), "rule shown as 'usual here', changeable")
        await sh.get_by_role("button", name="More…").click(); await pg.wait_for_timeout(200)
        names = await sh.locator(".unit-chips[aria-label^='By bag'] .chip").all_inner_texts()
        ok(all(x in names for x in ["bag", "sack", "gunny bag", "carton", "bale", "package"]), f"all package types reachable: {names}")
        await sh.get_by_role("radio", name="crate", exact=True).click(); await sh.get_by_role("button", name="Done").click(); await pg.wait_for_timeout(300)
        await pg.locator(".up-work summary").click(); await pg.wait_for_timeout(200)
        ok("TEST SOURCE" in await pg.locator(".up-work").inner_text(), "working names where the crate weight came from")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(800)
        await pg.screenshot(path="units_te.png", full_page=True)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu Today no overlap {issues}")
        await pg.locator(".up-current").click(); await pg.wait_for_timeout(300)
        ok("బరువు ప్రకారం" in await pg.locator(".sheet").inner_text(), "Telugu sheet")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu sheet no overlap {issues}")
        await pg.keyboard.press("Escape"); await pg.locator("header .lang").click(); await pg.wait_for_timeout(500)
        # coconut: no conversion
        await pg.evaluate("localStorage.setItem('selection', JSON.stringify({crop:'Coconut', district:'East Godavari'}))"); await pg.goto(URL); await pg.wait_for_timeout(4000)
        ok(await pg.locator(".up-current").count() == 0, "coconut: no unit conversion offered")
        ok(not errors, f"no page errors {errors}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
