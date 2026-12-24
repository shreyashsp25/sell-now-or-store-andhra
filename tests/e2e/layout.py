import sys
import asyncio, random, json
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
import os
AUDIT = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "audit.js")).read()
CONTRAST = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "contrast.js")).read()   # text below 3:1 against its background
async def main():
    mobile = "9" + "".join(random.choice("0123456789") for _ in range(9))
    total = 0
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for width, big in ((360, False), (390, False), (412, False), (360, True)):
            for lang in ("te", "en"):
                ctx = await b.new_context(viewport={"width": width, "height": 800}, device_scale_factor=2, is_mobile=True, has_touch=True)
                pg = await ctx.new_page()
                await pg.add_init_script(f"localStorage.setItem('lang','{lang}'); localStorage.setItem('roles', JSON.stringify({{active:'farmer',list:['farmer'],chosen:true}}));sessionStorage.setItem('roleSession','1'); localStorage.setItem('selection', JSON.stringify({{place:'748', qty: 20, moneyWeeks: 12}})); localStorage.setItem('textSize','{'big' if big else 'normal'}'); localStorage.setItem('guideSeen', '{'1' if big else '0'}')")
                async def check(label):
                    nonlocal total
                    await pg.wait_for_timeout(900)
                    issues = await pg.evaluate(AUDIT) + ["hard to read: " + x for x in await pg.evaluate(CONTRAST)]
                    total += len(issues)
                    print(f"[{width}px{' big' if big else ''} {lang}] {label}: {'clean' if not issues else ''}")
                    for i in issues: print("     -", i)
                await pg.goto(URL + "#/login"); await pg.wait_for_selector(".auth-card"); await check("sign-in")
                await pg.locator(".seg button").nth(1).click(); await check("sign-up")
                if width == 360 and lang == "te" and not big:   # one account, reused
                    await pg.locator("input").first.fill("Layout Test"); await pg.locator("input[type=tel]").fill(mobile)
                    await pg.locator("input.pin").fill("975310"); await pg.locator(".check input").check()
                    await pg.locator(".auth-card .btn-primary").click()
                else:
                    await pg.locator(".seg button").nth(0).click()
                    await pg.locator("input[type=tel]").fill(mobile); await pg.locator("input.pin").fill("975310"); await pg.locator(".auth-card .btn-primary").click()
                await pg.wait_for_selector(".verdict-patti, .rows", timeout=60000); await pg.wait_for_timeout(1500)
                for crop in ("Paddy", "Dry Chillies", "Onion", "Tomato", "Cashew", "Cauliflower", "Banana", "Groundnut Kernels"):
                    await pg.evaluate(f"localStorage.setItem('selection', JSON.stringify({{crop: '{crop}', place: '748', qty: 20, moneyWeeks: 12}})); dispatchEvent(new Event('selection'))")
                    await pg.wait_for_selector(".verdict-patti, .rows, .prices-only, .price-big", timeout=60000); await pg.wait_for_timeout(2500)
                    await check(f"today {crop}")
                    if await pg.locator(".prices-only").count() or not await pg.locator(".details-btn").count():
                        continue
                    await pg.locator(".more-info > summary").click(); await pg.locator(".details-btn").click(); await pg.evaluate("document.querySelectorAll('details.chart-sec').forEach(d => d.open = true)"); await pg.wait_for_selector(".chart"); await check(f"today {crop} details")
                    await pg.locator(".details-btn").click()
                await pg.locator(".crop-current").first.click(); await check("crop tiles"); await pg.locator(".crop-search").fill("go"); await check("crop search")
                await pg.locator(".tile").first.click()
                await pg.evaluate("localStorage.setItem('selection', JSON.stringify({crop: 'Banana', place: '748', qty: 20, moneyWeeks: 12})); dispatchEvent(new Event('selection'))")
                for route in ("prices", "records", "report", "profile", "privacy", "delete-account"):
                    await pg.goto(URL + "#/" + route); await pg.wait_for_timeout(2500); await check(route)
                if width == 360 and lang == "en" and big:
                    await pg.goto(URL + "#/profile"); await pg.locator(".danger-zone .btn").click(); await pg.locator(".danger-zone input").fill("DELETE")
                    await pg.locator(".btn-danger").click(); await pg.wait_for_timeout(2500)
                await ctx.close()
        await b.close()
    print("TOTAL ISSUES:", total)
asyncio.run(main())
