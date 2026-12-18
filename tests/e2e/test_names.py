import asyncio, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
AUDIT = open("audit.js").read()
async def main():
    res = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for lang in ("te", "en"):
            ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True, has_touch=True)
            await ctx.route("**/rest/v1/app_settings*", lambda r: r.fulfill(status=200, content_type="application/json", body="[]"))  # no helper set: email fallback
            pg = await ctx.new_page(); await pg.add_init_script(f"localStorage.setItem('lang','{lang}')")
            await pg.goto(URL + "#/login"); await pg.wait_for_selector(".auth-card")
            await pg.locator(".auth-links .link").click(); await pg.wait_for_selector("text=reachjananisree@gmail.com", timeout=15000)
            iss = await pg.evaluate(AUDIT); res.append((not iss, f"{lang} forgot-PIN fallback lists both emails, no overflow {iss}"))
            if lang == "te": await pg.screenshot(path="forgot_fallback_te.png")
            for route, label in (("privacy", "privacy"), ("delete-account", "delete account")):
                await pg.goto(URL + "#/" + route); await pg.wait_for_timeout(1500)
                txt = await pg.locator("main, body").first.inner_text()
                both = "reachjananisree@gmail.com" in txt and "piriyayash@gmail.com" in txt and ("Janani Sree M" in txt or "జనని శ్రీ ఎం" in txt or route == "delete-account")
                iss = await pg.evaluate(AUDIT); res.append((both and not iss, f"{lang} {label}: both names/emails, no overflow {iss}"))
            await ctx.close()
        for f in ("privacy.html", "delete-account.html"):
            ctx = await b.new_context(viewport={"width": 360, "height": 780}); pg = await ctx.new_page()
            await pg.goto(URL + f); txt = await pg.inner_text("body")
            res.append(("reachjananisree@gmail.com" in txt and "Janani Sree M" in txt, f"public {f}: Janani Sree M + her email"))
            await ctx.close()
        await b.close()
    for o, m in res: print(("PASS " if o else "FAIL ") + m)
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
