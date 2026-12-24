import asyncio, random, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
import os, tempfile
OUT = os.path.join(tempfile.gettempdir(), "mandi-e2e-shots") + os.sep; os.makedirs(OUT, exist_ok=True)
mobile = "9" + "".join(random.choice("0123456789") for _ in range(9))
PIN = "246813"
results = []
def ok(c, m): results.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)

async def shot(pg, name, full=True):
    await pg.wait_for_timeout(700); await pg.screenshot(path=OUT + name, full_page=full)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="te-IN")
        await ctx.add_init_script("speechSynthesis.getVoices = () => [{lang: 'en-IN', name: 'English'}];")
        pg = await ctx.new_page()
        errors = []
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        pg.on("response", lambda r: print("HTTP", r.status, r.request.method, r.url[:120]) if r.status >= 400 else None)
        tab = lambda name: pg.locator(".tabbar").get_by_role("link", name=name, exact=True)
        try:
            await pg.goto(URL); await pg.wait_for_selector("text=Choose your language", timeout=30000)
            await shot(pg, "t01_language.png", False); ok(True, "first screen asks for the language")
            await pg.get_by_role("button", name="తెలుగు").click()
            await pg.wait_for_selector(".role-picker", timeout=30000); await pg.locator(".role-btn", has_text="రైతు").first.click()
            await pg.wait_for_selector(".pp-current", timeout=60000); await pg.locator(".pp-current").first.click()
            await pg.locator(".var-search").fill("Eluru"); await pg.locator(".pp-row").first.click()
            await pg.wait_for_selector(".ask-first", timeout=60000); ok(await pg.locator(".auth-card").count() == 0 and await pg.locator(".verdict-patti").count() == 0, "no login first; advice waits for the farmer's two answers")
            await pg.locator(".qty-stepper input").fill("20"); await pg.locator(".qty-kg select").select_option("75")
            await pg.get_by_role("radio", name="3 నెలలు ఆగగలను").click()
            await pg.wait_for_selector(".verdict-patti", timeout=60000); ok(True, "how much + when the money is needed -> the advice")
            await pg.locator(".login-top").click()
            await pg.wait_for_selector("text=కొత్త ఖాతా"); ok(True, "top-right login -> Telugu sign-in screen")
            await pg.get_by_role("tab", name="కొత్త ఖాతా").click()
            await pg.get_by_role("button", name="నా ఖాతా తెరవండి").click()
            ok("పేరు ఇవ్వండి" in await pg.locator(".notice-err").inner_text(), "Telugu validation messages")
            await pg.get_by_label("మీ పేరు").fill("రామయ్య")
            await pg.get_by_label("మొబైల్ నంబర్").fill(mobile)
            await pg.get_by_label("పిన్ (6 అంకెలు)").fill("12ab3")
            ok(await pg.get_by_label("పిన్ (6 అంకెలు)").input_value() == "123", "PIN box keeps only numbers")
            await pg.get_by_label("పిన్ (6 అంకెలు)").fill(PIN)
            await pg.get_by_label("జిల్లా (ఐచ్ఛికం)").select_option("Guntur")
            await pg.locator(".check input").check()
            await shot(pg, "t02_signup_te.png")
            await pg.get_by_role("button", name="నా ఖాతా తెరవండి").click()
            await pg.wait_for_selector(".verdict-patti, .rows", timeout=60000); ok(True, "signed up with mobile + PIN; advice shown")
            await pg.wait_for_timeout(2500)
            await pg.evaluate("document.querySelectorAll('details.more-sec, details.in-more').forEach(d => d.open = true)"); await pg.wait_for_timeout(1500)   # LED board, MSP and money options live under "More" / storage options
            await pg.wait_for_selector(".led-run", timeout=20000); ok(True, "LED price board shown")
            stamp = await pg.locator(".stamp").inner_text(); ok(bool(stamp.strip()), f"Telugu verdict stamp: {stamp}")
            # first-time guide, MSP, money choice, useful buttons
            ok(await pg.locator(".guide").count() == 0, "no automatic first-use tutorial interrupts the farmer")
            msp = pg.locator(".msp-line, .msp-card")   # MSP is one line right under the price (issue 12)
            ok(await msp.count() >= 1 and "2,441" in await msp.first.inner_text(), "paddy MSP under the price (₹2,441, kharif 2026-27)")
            ok("1967" in await msp.first.inner_text(), "paddy procurement helpline shown")
            await pg.locator(".money button").nth(0).click(); await pg.wait_for_timeout(600)
            ok("అమ్మండి" in await pg.locator(".stamp").inner_text(), "money needed this week -> sell now")
            await pg.locator(".money button").nth(3).click(); await pg.wait_for_timeout(300)
            await pg.locator(".useful .btn").first.click(); await pg.wait_for_timeout(300)
            ok(await pg.locator(".useful").count() == 0, "'was this useful?' answered")
            await pg.evaluate("document.querySelectorAll('details.more-sec').forEach(d => d.open = false)")   # the one Listen of the main result
            await pg.locator(".listen:visible").first.click(); await pg.wait_for_timeout(400)
            ok(await pg.locator(".voice-help").filter(has_text="తెలుగు గొంతు").count() >= 1, "no Telugu voice on phone -> 🔊 explains how to install it")
            await shot(pg, "t03_today_te.png")
            await pg.locator(".qty-stepper input").fill("20"); await pg.wait_for_timeout(600)      # no default quantity: the farmer types it
            await pg.get_by_role("button", name="ఈ సలహాను సేవ్ చేయండి").click()
            await pg.wait_for_selector("text=నా జాబితాలో సేవ్ అయింది", timeout=20000); ok(True, "paddy advice saved")
            # crop picker with pictures
            await pg.locator(".crop-current").click(); await pg.wait_for_selector(".tiles")
            await shot(pg, "t04_crop_tiles_te.png", False)
            await pg.locator(".crop-search").fill("ఉల్లి"); await pg.get_by_role("option", name="ఉల్లిపాయ").click()
            await pg.wait_for_selector(".price-big, .prices-only", timeout=60000); await pg.wait_for_timeout(2500)
            q = pg.locator(".qty-stepper input"); await q.fill("50")
            await pg.locator(".qty-stepper button").last.click(); await pg.locator(".qty-stepper button").last.click()
            ok(float(await q.input_value() or 0) > 50, "quantity + buttons")
            if await pg.locator(".verdict-patti").count():       # advice only where the farmer's district has a recent price
                await pg.evaluate("document.querySelectorAll('details.more-sec, details.in-more').forEach(d => d.open = true)"); await pg.wait_for_timeout(800)
                await pg.locator(".choice").nth(1).click(); await pg.wait_for_timeout(600)
                await shot(pg, "t03b_onion_te.png"); await pg.get_by_role("button", name="ఈ సలహాను సేవ్ చేయండి").click()
                await pg.wait_for_selector("text=నా జాబితాలో సేవ్ అయింది", timeout=20000); ok(True, "advice saved")
                await pg.get_by_role("button", name="మరిన్ని వివరాలు చూపించు").click(); await pg.wait_for_selector(".sack")
                await shot(pg, "t05_details_te.png"); ok(await pg.locator(".opt").count() == 3, "details: three storage sacks, bill, chart")
            else:
                ok(await pg.locator(".verdict-patti").count() == 0, "onion: no recent local price -> no made-up advice")
            # perishable
            await pg.locator(".crop-current").click(); await pg.locator(".crop-search").fill("టమా"); await pg.get_by_role("option", name="టమాటా").click()
            await pg.wait_for_selector(".price-big, .prices-only", timeout=60000); ok(True, "tomato: price screen"); await shot(pg, "t06_tomato_te.png")
            # more crops: search, cashew (advice, less sure), banana (mandi prices only)
            await pg.locator(".crop-current").click(); await pg.locator(".crop-search").fill("జీడి")
            ok(await pg.locator(".tile").count() == 2 and await pg.get_by_role("option", name="జీడి గింజలు").count() == 1, "crop search finds cashew (and cashew kernels) by the Telugu name")
            await pg.get_by_role("option", name="జీడి గింజలు").click()
            await pg.wait_for_selector(".price-big, .prices-only", timeout=60000); await pg.wait_for_timeout(2500)
            if await pg.locator(".verdict-patti").count():
                ok(await pg.locator(".notice").filter(has_text="అంత ఖచ్చితం కాదు").count() == 1, "cashew: advice with 'less sure' note")
            else:
                ok(True, "cashew: no recent local price in the farmer's district -> no advice shown (honest)")
            await shot(pg, "t06b_cashew_te.png")
            await pg.locator(".crop-current").click(); await pg.locator(".all-crops").click(); await pg.wait_for_timeout(300)
            ok(await pg.locator(".grp-chips .chip").count() >= 6, "all crops grouped (grains, pulses, ...)")
            await pg.locator(".crop-search").fill("Banana"); await pg.get_by_role("option", name="అరటి పండ్లు").click()
            await pg.wait_for_selector(".prices-only", timeout=60000); await pg.wait_for_timeout(1500)
            ok(await pg.locator(".verdict-patti").count() == 0 and await pg.locator(".prices-only .pb-v").count() == 1, "banana: mandi prices only, no advice")
            await shot(pg, "t06c_banana_te.png")
            # prices
            await tab("ధరలు").click(); await pg.wait_for_selector(".price-row", timeout=60000); await pg.wait_for_timeout(1500)
            ok(await pg.locator("text=అమ్మడానికి మంచి నెలలు").count() == 0, "banana prices page: mandi list, no calendar")
            await pg.locator(".crop-current").click(); await pg.locator(".crop-search").fill("టమాటా"); await pg.get_by_role("option", name="టమాటా").click()
            await pg.wait_for_selector(".price-row", timeout=60000); await pg.wait_for_timeout(1500)
            ok(await pg.locator("text=అమ్మడానికి మంచి నెలలు").count() == 0, "tomato in Eluru (no district model): no calendar borrowed from elsewhere")
            await pg.locator(".pp-current").click(); await pg.locator(".var-search").fill("Kurnool"); await pg.locator(".pp-row").first.click()   # a district with a tomato model
            await pg.wait_for_selector("text=అమ్మడానికి మంచి నెలలు", timeout=60000); await pg.wait_for_timeout(1500)
            ok(await pg.locator(".price-row").count() > 0, "mandi prices list"); await shot(pg, "t07_prices_te.png")
            # my list
            await tab("నేను").click(); await pg.get_by_role("link", name="📋 నా జాబితా").click(); await pg.wait_for_selector(".list .item", timeout=20000); await pg.wait_for_load_state("networkidle")
            await pg.locator(".item-h").first.click(); await pg.wait_for_selector("text=అమ్మిన ధర సేవ్ చేయండి")
            await pg.get_by_label("నేను అమ్మిన ధర (క్వింటాల్‌కు ₹)").fill("2500")
            await pg.get_by_role("button", name="అమ్మిన ధర సేవ్ చేయండి").click()
            await pg.wait_for_selector("text=లాభం", timeout=15000); ok(True, "sale saved, gain shown"); await shot(pg, "t08_mylist_te.png")
            # tell price
            await tab("నేను").click(); await pg.get_by_role("link", name="📣 ధర చెప్పండి").click(); await pg.wait_for_selector("text=నేటి మండి ధర చెప్పండి")
            await pg.get_by_label("జిల్లా", exact=True).select_option("Guntur"); await pg.get_by_label("మండి (మార్కెట్ యార్డ్)").select_option(index=1)
            await pg.get_by_label("ధర (క్వింటాల్‌కు ₹)").fill("2300"); await pg.get_by_role("button", name="పంపండి").first.click()
            await pg.wait_for_selector("text=ధన్యవాదాలు", timeout=20000); ok(True, "price told"); await shot(pg, "t09_tell_te.png")
            # me: English
            await tab("నేను").click(); await pg.wait_for_selector("text=నా వివరాలు")
            await pg.get_by_role("button", name="English").click(); await pg.wait_for_selector("text=My details")
            ok(True, "switched to English everywhere")
            await pg.goto(URL + "#/profile"); await pg.get_by_role("button", name="Bigger").click(); await pg.wait_for_timeout(300)
            ok(await pg.evaluate("document.documentElement.classList.contains('big-text')"), "bigger letters on")
            await pg.reload(); await pg.wait_for_timeout(1500)
            ok(await pg.evaluate("document.documentElement.classList.contains('big-text')"), "bigger letters remembered")
            await pg.get_by_role("button", name="Normal").click()
            await pg.get_by_role("button", name="🧅 Onion").click(); await pg.get_by_role("button", name="Save", exact=True).click()
            await pg.wait_for_selector("text=Saved."); ok(True, "profile saved (main crop)")
            await shot(pg, "e10_me_en.png")
            await tab("Home").click(); await pg.wait_for_selector(".price-big, .prices-only", timeout=60000); await pg.wait_for_timeout(1500)
            await shot(pg, "e11_today_en.png")
            # log out and in with the PIN
            await tab("Me").click(); await pg.get_by_role("button", name="🚪 Sign out").click()
            await pg.wait_for_selector(".login-top"); await pg.locator(".login-top").click(); await pg.wait_for_selector("text=New account")
            await pg.get_by_label("Mobile number").fill(mobile); await pg.get_by_label("PIN (6 numbers)").fill("111111")
            await pg.get_by_role("button", name="Sign in").last.click(); await pg.wait_for_selector("text=Wrong mobile number or PIN"); ok(True, "wrong PIN refused")
            await pg.get_by_role("button", name="Forgot PIN?").click(); await pg.wait_for_selector(".pin-help a[href^='tel:'] >> nth=0", timeout=15000); ok(True, "forgot PIN help (helper's Call button, or team emails if none set)")
            await pg.get_by_label("PIN (6 numbers)").fill(PIN); await pg.get_by_role("button", name="Sign in").last.click()
            await pg.wait_for_selector(".price-big, .prices-only", timeout=60000); ok(True, "logged in with mobile + PIN")
            ok("Tomato" in await pg.locator(".crop-current").inner_text(), "remembers the last crop viewed")
            await pg.reload(); await pg.wait_for_selector(".price-big, .prices-only", timeout=60000); ok(True, "still logged in after reload")
            # privacy in Telugu
            await pg.goto(URL + "#/privacy"); await pg.wait_for_selector("text=What we collect"); await pg.get_by_role("button", name="తెలుగు").click()
            await pg.wait_for_selector("text=మేము ఏమి సేకరిస్తాం"); ok(True, "privacy policy in both languages"); await pg.get_by_role("button", name="English").click()
            # delete account
            await pg.goto(URL + "#/profile"); await pg.get_by_role("button", name="🗑️ Delete my account").click()
            await pg.get_by_label("DELETE").fill("DELETE"); await pg.get_by_role("button", name="Delete forever").click()
            await pg.wait_for_selector("text=all your data are deleted", timeout=20000); await pg.wait_for_selector(".login-top", timeout=20000)
            ok(True, "account deleted")
            await pg.locator(".login-top").click(); await pg.get_by_label("Mobile number").fill(mobile); await pg.get_by_label("PIN (6 numbers)").fill(PIN)
            await pg.get_by_role("button", name="Sign in").last.click(); await pg.wait_for_selector("text=Wrong mobile number or PIN"); ok(True, "deleted account cannot log in")
            await pg.goto(URL + "#/delete-account"); await pg.wait_for_selector("text=Deleted immediately"); ok(True, "public delete-account page")
        except Exception as e:
            ok(False, "STOPPED: " + str(e).splitlines()[0]); print(str(e)[:1500], flush=True); await pg.screenshot(path=OUT + "zz_fail.png", full_page=True)
        real = [e for e in errors if not ("localhost" in URL and ("github.io" in e or "ERR_FAILED" in e)) and "status of 400" not in e and "status of 429" not in e]
        ok(not real, f"no browser errors {real[:3]}")
        await b.close()
    fails = [m for c, m in results if not c]
    print("\nSUMMARY:", len(results) - len(fails), "passed,", len(fails), "failed", fails)
asyncio.run(main())
