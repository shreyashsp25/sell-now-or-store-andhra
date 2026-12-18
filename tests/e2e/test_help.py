import asyncio, json, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
async def main():
    res = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        await pg.add_init_script("localStorage.setItem('lang','te')")
        rows = [{"key": "support_name", "value": "మండి డెస్క్ టీమ్"}, {"key": "support_phone", "value": "98765 43210"}, {"key": "support_whatsapp", "value": "+91 9123456780"}]
        await pg.route("**/rest/v1/app_settings*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(rows)))
        await pg.goto(URL + "#/login"); await pg.wait_for_selector(".auth-card")
        await pg.locator("input[type=tel]").fill("9440012345")
        await pg.get_by_role("button", name="పిన్ మర్చిపోయారా?").click(); await pg.wait_for_selector(".pin-help")
        call = await pg.locator(".pin-help a").nth(0).get_attribute("href"); wa = await pg.locator(".pin-help a").nth(1).get_attribute("href")
        res.append((call == "tel:+919876543210", f"call button {call}"))
        res.append((wa.startswith("https://wa.me/919123456780?text=") and "9440012345" in wa, "WhatsApp button with the farmer's mobile in the message"))
        res.append(("మండి డెస్క్ టీమ్" in await pg.locator(".pin-help").inner_text(), "helper name shown"))
        await pg.screenshot(path="pin_help_te.png")
        issues = await pg.evaluate(open("audit.js").read()); res.append((not issues, f"no overlap on the PIN help {issues}"))
        await b.close()
    for okk, m in res: print(("PASS " if okk else "FAIL ") + m)
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
