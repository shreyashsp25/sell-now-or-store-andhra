import asyncio, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
num = lambda s: float(re.sub(r"[^0-9.]", "", s.replace(",", "")) or 0)
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.add_init_script("if(!localStorage.getItem('lang')){localStorage.setItem('lang','en');localStorage.setItem('selection', JSON.stringify({crop:'Groundnut', district:'Kurnool'}))}")
        await pg.goto(URL); await pg.wait_for_selector(".mic-top", timeout=60000)   # Ask opens from the 🎤 in the top bar
        await pg.locator(".mic-top").click(); await pg.wait_for_selector(".ask-form", timeout=20000)
        async def ask(q):
            await pg.locator(".ask-form input").fill(q); await pg.locator(".ask-form button[type=submit]").click()
            await pg.wait_for_selector(".ask-text", timeout=20000); await pg.wait_for_timeout(1500)
            return await pg.locator(".ask-text").inner_text()
        a = await ask("paddy price in Kurnool")
        ok(re.search(r"Paddy in Kurnool on .*₹[\d,]+ per quintal", a) is not None or "No mandi in Kurnool" in a, f"price answer: {a}")
        ok(await pg.get_by_role("link", name="See all mandi prices").count() == 1 or "No mandi" in a, "link to prices")
        a = await ask("2400 per quintal in kg"); ok("₹24" in a and "per kg" in a, f"rate conversion: {a}")
        a = await ask("2400 per quintal in bag"); ok("no fixed weight" in a, f"bag without weight refused: {a}")
        a = await ask("25 bags of 80 kg"); ok("2,000 kg" in a and "20 quintals" in a, f"bags: {a}")
        a = await ask("msp of paddy"); ok("per quintal" in a or "no MSP" in a, f"msp: {a}")
        a = await ask("tell me a joke"); ok("can't answer" in a, f"unknown is honest: {a}")
        a = await ask("should I sell or store groundnut")
        # the advice itself in the answer (not "see another screen"), with a sane break-even price (1x-1.5x today's)
        nums = [num(x) for x in re.findall(r"₹[\d,]+", a)]
        be = re.search(r"pay only if the price reached ₹([\d,]+)", a)   # the break-even, by its wording (an MSP gap may come first)
        ok("Advice:" in a and (not be or nums[0] <= int(be.group(1).replace(",", "")) <= nums[0] * 1.5) or "no recent mandi price" in a, f"sell: {a}")
        if "below the support price" in a: ok("Rythu Seva Kendram" in a and "If no centre is buying" in a, "sell below MSP: says where to ask first")
        await pg.get_by_role("link", name="Open advice").click(); await pg.wait_for_selector(".price-big", timeout=30000)
        ok(True, "advice opens")
        await pg.goto(URL + "#/ask"); await pg.wait_for_selector(".ask-ex")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(600)
        await pg.locator(".ask-ex .chip").first.click(); await pg.wait_for_selector(".ask-text"); await pg.wait_for_timeout(2500)
        a = await pg.locator(".ask-text").inner_text(); ok("వేరుశనగ" in a and "ధర" in a, f"Telugu example (now uses the farmer's own crop, Groundnut) answered in Telugu: {a}")
        a = await ask("గుంటూరులో ఎండు మిర్చి ధర"); ok("గుంటూరు" in a and "ఎండు మిర్చి" in a, f"Telugu typed question: {a}")
        a = await ask("80 కిలోల 25 బస్తాలు"); ok("2,000 కిలోలు" in a, f"Telugu bags: {a}")
        await pg.screenshot(path="ask_te.png", full_page=True)
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap {issues}")
        ok(not errors, f"no page errors {errors}")
        # speech mishears districts ("Prices in Srikakulam" heard as "Praise in srika column"); switching language re-says the answer
        await pg.goto(URL); await pg.evaluate("localStorage.setItem('lang','en')"); await pg.reload(); await pg.wait_for_selector(".mic-top", timeout=60000)
        await pg.locator(".mic-top").click(); await pg.wait_for_selector(".ask-form", timeout=20000)
        a = await ask("Praise in srika column mango")
        ok("Mango" in a and "Srikakulam" in a, f"misheard district matched by sound: {a[:120]}")
        await pg.locator("header .lang").click(); await pg.wait_for_timeout(2500)
        a = await pg.locator(".ask-text").inner_text()
        ok("మామిడి" in a and "శ్రీకాకుళం" in a and "Mango" not in a, f"after switching to Telugu the answer is in Telugu: {a[:120]}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
