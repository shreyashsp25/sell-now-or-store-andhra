"""Try the app without an account: all reading features work, saving asks to join, joining keeps the farmer's choices."""
import asyncio, random, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
mobile = "9" + "".join(random.choice("0123456789") for _ in range(9))
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        errors, writes = [], []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("request", lambda r: writes.append(r.url) if r.method in ("POST", "PATCH", "DELETE") and "/rest/v1/" in r.url and "/rpc/" not in r.url else None)
        try:
            await pg.goto(URL); await pg.wait_for_selector("text=Choose your language", timeout=30000)
            await pg.get_by_role("button", name="తెలుగు").click()
            await pg.wait_for_selector(".role-picker", timeout=30000); await pg.locator(".role-btn", has_text="రైతు").first.click()
            await pg.wait_for_selector(".pp-current", timeout=60000); await pg.locator(".pp-current").first.click()
            await pg.locator(".var-search").fill("Eluru"); await pg.locator(".pp-row").first.click()
            await pg.wait_for_selector(".ask-first", timeout=60000)            # the advice waits for "how much" and "when"
            await pg.locator(".qty-pick > .qty-unit select").select_option("quintal"); await pg.locator(".qty-stepper input").fill("20")
            await pg.get_by_role("radio", name="3 నెలలు ఆగగలను").click()
            await pg.wait_for_selector(".verdict-patti", timeout=60000); await pg.wait_for_timeout(1500)
            ok(await pg.locator(".auth-card").count() == 0, "app opens straight to the advice, no login screen")
            ok((await pg.locator("header .login-top").inner_text()).strip() == "లాగిన్", "login button at top right")
            await pg.screenshot(path="guest_landing_te.png", full_page=True)
            issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"landing (Telugu) no overlap {issues}")
            ok(await pg.locator(".join-card").count() == 0, "no sign-up card on the main screen (account offered under Me)")
            await pg.evaluate("document.querySelectorAll('details.more-sec, details.in-more').forEach(d => d.open = true)"); await pg.wait_for_timeout(1500)   # weather, MSP, LED board and details live under "More"
            try: await pg.wait_for_selector(".led-run", timeout=20000); ok(True, "LED price board works for guests")
            except Exception: ok(False, "LED price board works for guests")
            ok(await pg.locator(".wx").count() == 1 and (await pg.locator(".msp-line").count() == 1 or await pg.locator(".msp-card").count() == 1), "weather and MSP work for guests (MSP is one line under the price)")
            ok(await pg.get_by_role("button", name="ఈ సలహాను సేవ్ చేయండి").count() == 0, "no save button for guests")
            await pg.get_by_role("button", name="మరిన్ని వివరాలు చూపించు").click(); await pg.wait_for_selector(".sack")
            ok(True, "details work for guests")
            await pg.locator(".crop-current").click(); await pg.locator(".crop-search").fill("ఉల్లి"); await pg.get_by_role("option", name="ఉల్లిపాయ").click()
            await pg.wait_for_selector(".price-big, .prices-only", timeout=60000)   # advice only where a local price exists; the price card always
            ok("ఉల్లిపాయ" in await pg.locator(".crop-current").inner_text(), "crop change works for guests")
            await pg.screenshot(path="guest_today_te.png", full_page=True)
            issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Today as guest no overlap {issues}")
            tab = lambda n: pg.locator(".tabbar a").nth(n)
            await pg.evaluate("scrollTo(0, 0)"); await pg.wait_for_timeout(300)
            await tab(1).click(force=True); await pg.wait_for_timeout(2500)
            ok(await pg.locator(".join-card").count() == 0 and await pg.locator(".card").count() >= 1, "prices page works for guests")
            for i, name in [(3, "me")]:
                await tab(i).click(force=True); await pg.wait_for_timeout(800)
                ok(await pg.locator(".join-card").count() == 1, f"{name}: join card")
                issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"{name} no overlap {issues}")
            await pg.screenshot(path="guest_me_te.png", full_page=True)
            await pg.reload(); await pg.wait_for_selector(".login-top", timeout=30000); ok(True, "still opens without login after reopening")
            await pg.goto(URL + "#/admin"); await pg.wait_for_timeout(800); ok("#/admin" not in pg.url, "admin page closed to guests")
            ok(not writes, f"guest wrote nothing to the database {writes}")
            # join
            await pg.goto(URL + "#/profile"); await pg.wait_for_selector(".join-card"); await pg.locator(".join-card .btn-primary").click()
            await pg.wait_for_selector(".auth-card"); ok(await pg.get_by_role("tab", name="కొత్త ఖాతా").get_attribute("aria-selected") == "true", "join -> new account tab open")
            await pg.get_by_label("మీ పేరు").fill("అతిథి పరీక్ష"); await pg.get_by_label("మొబైల్ నంబర్").fill(mobile)
            await pg.get_by_label("పిన్ (6 అంకెలు)").fill("246813"); await pg.locator(".check input").check()
            await pg.get_by_role("button", name="నా ఖాతా తెరవండి").click()
            await pg.wait_for_selector(".price-big, .prices-only", timeout=60000); await pg.wait_for_timeout(1000)
            ok(await pg.locator(".login-top").count() == 0, "signed up: login button gone")
            ok("ఉల్లి" in await pg.locator(".crop-current").inner_text(), "crop chosen as guest is kept")
            await pg.locator(".crop-current").click(); await pg.locator(".crop-search").fill("వరి"); await pg.get_by_role("option", name="వరి").first.click()
            await pg.wait_for_selector(".verdict-patti", timeout=60000); await pg.wait_for_timeout(800)
            await pg.evaluate("document.querySelectorAll('details.more-sec, details.in-more').forEach(d => d.open = true)"); await pg.wait_for_timeout(800)
            await pg.locator(".qty-stepper input").fill(""); await pg.locator(".qty-stepper input").blur(); await pg.wait_for_timeout(600)   # the amount typed as a guest is remembered: clear it
            ok(await pg.get_by_role("button", name="ఈ సలహాను సేవ్ చేయండి").count() == 0, "no save without a quantity (no default quantity)")
            await pg.locator(".qty-stepper input").fill("20"); await pg.wait_for_timeout(600)
            ok(await pg.get_by_role("button", name="ఈ సలహాను సేవ్ చేయండి").count() == 1, "save button now shown")
            ok(not errors, f"no page errors {errors}")
        except Exception as e:
            ok(False, f'STOPPED {str(e)[:300]}'); await pg.screenshot(path='guest_fail.png')
        finally:
            await pg.goto(URL + "#/profile"); await pg.wait_for_timeout(1500)
            if await pg.locator("header .lang").count() and (await pg.locator("header .lang").inner_text()).strip() == "English":
                await pg.locator("header .lang").click(force=True); await pg.wait_for_timeout(500)
            if await pg.get_by_role("button", name="🗑️ Delete my account").count():
                await pg.get_by_role("button", name="🗑️ Delete my account").click()
                await pg.get_by_label("DELETE").fill("DELETE"); await pg.get_by_role("button", name="Delete forever").click()
                await pg.wait_for_selector("text=all your data are deleted", timeout=20000); print("test account deleted")
            await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
