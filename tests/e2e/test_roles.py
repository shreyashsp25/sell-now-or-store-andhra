"""Prompt 5 role journeys (real prices from the database; Open-Meteo given a controlled reply).
Farmer 25 bags x 80 kg paddy with expenses, wheat without a validated local prediction, coconut by count, rice mill with
several products, trader comparing two mandis after transport, buyer delivered prices, FPO shared-cost allocation,
Telugu/English role switching, guest privacy (role never shows Admin; RLS hides private tables), 360 px layout.
  python3 tests/e2e/test_roles.py [URL]
"""
import asyncio, json, os, re, sys, urllib.request, urllib.error
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
def money(s):
    m = re.findall(r"₹\s*([\d,]+(?:\.\d+)?)", s or "")
    return [float(x.replace(",", "")) for x in m]
WX = {"current": {"time": "2026-12-22T18:15", "temperature_2m": 24.6, "relative_humidity_2m": 71, "precipitation": 0, "weather_code": 1},
      "daily": {"precipitation_sum": [0], "temperature_2m_max": [29], "precipitation_probability_max": [10]}}


async def page(b, lang="en", sel=None, roles=None, path="", ask=False):
    ctx = await b.new_context(viewport={"width": 360, "height": 900}, is_mobile=True, has_touch=True)
    await ctx.route("**/api.open-meteo.com/**", lambda r: r.fulfill(status=200, content_type="application/json",
                    headers={"access-control-allow-origin": "*"}, body=json.dumps(WX)))
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    init = f"localStorage.setItem('lang','{lang}');localStorage.setItem('guideSeen','1');" if lang else ""
    if sel: init += f"localStorage.setItem('selection', JSON.stringify({json.dumps(sel)}));"
    if roles: init += f"localStorage.setItem('roles', JSON.stringify({json.dumps(roles)}));" + ("" if ask else "sessionStorage.setItem('roleSession','1');")
    await pg.add_init_script(f"if(!sessionStorage.getItem('seeded')){{sessionStorage.setItem('seeded','1');{init}}}")
    await pg.goto(URL + path)
    await pg.wait_for_timeout(2500)
    return ctx, pg, errs


async def layout_ok(pg, tag):
    r = await pg.evaluate("""() => {
      const over = document.documentElement.scrollWidth > innerWidth + 1;
      const small = [...document.querySelectorAll('main button, main a.btn, main select, main input:not([type=checkbox]):not([type=radio])')].filter(e => e.checkVisibility())
        .filter(e => e.offsetParent && e.getBoundingClientRect().height < 40).map(e => e.outerHTML.slice(0, 60));
      return { over, small: small.slice(0, 3), n: small.length };
    }""")
    ok(not r["over"] and r["n"] == 0, f"{tag}: 360 px, no sideways scroll, touch targets >= 40 px ({r['small']})")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # 1. first launch: language only, then role; no login prompt; guide waits until the role is chosen
        ctx, pg, errs = await page(b, lang=None)
        body = await pg.locator("body").inner_text()
        ok(await pg.get_by_role("button", name="English").count() >= 1 and await pg.locator(".role-picker").count() == 0
           and not re.search(r"Password|పాస్‌వర్డ్|Sign in to", body), "first launch: asks language only, no login prompt")
        await pg.get_by_role("button", name="English").first.click()
        await pg.wait_for_selector(".role-picker", timeout=30000)
        ok(await pg.locator(".guide").count() == 0 and await pg.locator("input[type=password]").count() == 0, "then role only (no guide, no login popup)")
        ok(await pg.locator(".signboard, .tarazu, svg").count() > 0, "agricultural art kept on the first screen")
        ok(await pg.locator(".role-btn").count() == 5, "first launch: 5 roles offered")
        tabs = await pg.locator(".tabbar .tab").all_inner_texts()
        ok([x.strip() for x in tabs] == ["Home", "Prices", "Alerts", "Me"], f"farmer default: 4 tabs {tabs}")
        await pg.locator(".role-btn", has_text="Farmer").click(); await pg.wait_for_timeout(500)
        ok(await pg.locator(".role-picker").count() == 0, "choice remembered: chooser hidden")
        ok(not errs, f"first launch: no page errors {errs[:1]}")
        await ctx.close()

        farmer = {"active": "farmer", "list": ["farmer"], "chosen": True}
        # 2. fresh guest: no district chosen for them, no quantity assumed, no money, no advice
        ctx, pg, errs = await page(b, roles=farmer)
        await pg.wait_for_selector(".inputs", timeout=60000); await pg.wait_for_timeout(4000)
        body = await pg.locator("main").inner_text()
        ok("Choose your district" in body and await pg.locator(".verdict-patti").count() == 0 and "₹" not in body.split("Your crop")[-1][:400],
           "fresh guest: asked for the district inline; no district, quantity, money or advice assumed")
        await ctx.close()

        # 3. Eluru paddy: crop switching never changes the district; 25 x 80 kg; Rs 2,500 x 20 q = Rs 50,000; unit change keeps the total
        ctx, pg, errs = await page(b, sel={"crop": "Paddy", "place": "748", "district": "West Godavari"}, roles=farmer)
        await pg.wait_for_selector(".qty-pick", timeout=60000); await pg.wait_for_timeout(3000)
        places = []
        for c in ["Maize", "Groundnut", "Wheat", "Paddy"]:
            await pg.evaluate(f"(() => {{ const s = JSON.parse(localStorage.getItem('selection')); s.crop = '{c}'; localStorage.setItem('selection', JSON.stringify(s)); dispatchEvent(new Event('selection')); }})()")
            await pg.wait_for_timeout(2500)
            places.append((await pg.locator(".place-row .pp-current b").first.inner_text()).strip() if await pg.locator(".place-row").count() else "")   # the district chip (folded or open)
        ok(all(x == "Eluru" for x in places), f"crop switching keeps the farmer's district: {places}")
        ok("₹" not in (await pg.locator(".qty-total").inner_text()), "no quantity entered -> no money total")
        h0 = await pg.evaluate("document.documentElement.scrollHeight")
        await pg.locator(".crop-current").click(); await pg.wait_for_timeout(400)
        ok(await pg.locator(".sheet").count() == 1 and await pg.evaluate("document.documentElement.scrollHeight") <= h0 + 50, "crop chooser opens as a sheet; page does not grow")
        await pg.locator(".sheet .x").click()
        q = pg.locator(".qty-stepper input")
        await pg.locator(".qty-pick > .qty-unit select").select_option("bag"); await pg.wait_for_timeout(200)
        await pg.locator(".qty-kg select").select_option("80"); await q.fill("25"); await pg.wait_for_timeout(300)
        ok("2,000 kg" in await pg.locator(".qty-total").inner_text(), "25 bags of 80 kg = 2,000 kg")
        if await pg.get_by_role("button", name=re.compile("My price is different")).count():
            await pg.get_by_role("button", name=re.compile("My price is different")).click()
        await pg.get_by_label(re.compile("Price you were offered|Price a buyer offered you")).first.fill("2500"); await pg.wait_for_timeout(600)
        t1 = await pg.locator(".qty-total").inner_text()
        ok("₹50,000" in t1, f"Rs 2,500 per quintal x 2,000 kg = Rs 50,000 ({t1.splitlines()[-1]!r})")
        us = pg.locator(".price-unit select").first
        if await us.count():
            await us.select_option("kg"); await pg.wait_for_timeout(400)
            ok("₹50,000" in await pg.locator(".qty-total").inner_text(), "changing the price display unit keeps the total")
        # money in hand: buyer collects / I deliver / not decided
        await pg.locator(".sell-exp > summary").click()
        await pg.get_by_role("radio", name="Buyer collects").click()
        await pg.get_by_label(re.compile("Deductions the buyer told you")).fill("500"); await pg.wait_for_timeout(300)
        box = await pg.locator(".net-box").inner_text()
        ok("₹49,500" in box and "at most" not in box and "delivery" not in box.lower(), f"buyer collects: no transport cost, net = 50,000 - 500 ({box.splitlines()[-2]!r})")
        await pg.get_by_role("radio", name="I deliver").click()
        box = await pg.locator(".net-box").inner_text()
        ok("at most" in box, "I deliver, cost not entered: net shown as 'at most', cost unknown")
        await pg.get_by_label(re.compile("My delivery cost")).fill("1000"); await pg.wait_for_timeout(300)
        ok("₹48,500" in await pg.locator(".net-box").inner_text(), "I deliver: net = 50,000 - 500 - 1,000")
        await pg.get_by_role("radio", name="Not decided").click()
        box = await pg.locator(".net-box").inner_text()
        ok("at most" in box and "transport" in box, "not decided: transport listed as unknown, never zero")
        ok(await pg.locator(".sell-exp .exp-row").count() == 0, "no detailed expense editor unless asked")
        ok(await pg.locator(".more-info").count() == 1 and not await pg.locator(".more-info").get_attribute("open"), "weather/mandis/MSP/charts folded under one 'More' section")
        vis = await pg.evaluate("[...document.querySelectorAll('main .listen')].filter(e => e.checkVisibility()).map(e => e.parentElement?.className)")
        ok(len(vis) <= 1, f"one Listen button on the main screen {vis}")
        await layout_ok(pg, "farmer paddy")
        ok(not errs, f"farmer paddy: no page errors {errs[:1]}")
        await ctx.close()

        # 4. wheat: no validated local prediction -> no sell/store verdict invented
        ctx, pg, errs = await page(b, sel={"crop": "Wheat", "place": "748", "district": "West Godavari"}, roles=farmer)
        await pg.wait_for_selector(".qty-pick", timeout=60000); await pg.wait_for_timeout(3000)
        body = await pg.locator("main").inner_text()
        ok(await pg.locator(".verdict-patti .stamp").count() == 0, "wheat: no sell/store verdict without a validated local prediction")
        ok(re.search(r"Mandi prices for Wheat|No price|forecast|Type the price", body) is not None, "wheat: contextual availability message shown")
        ok(not errs, f"wheat: no page errors {errs[:1]}")
        await ctx.close()

        # 4. coconut by count: price per piece typed, no kg invented
        ctx, pg, errs = await page(b, sel={"crop": "Coconut", "place": "748", "district": "West Godavari", "qtyBy": {"Coconut": {"n": 1000, "u": "piece"}}}, roles=farmer)
        await pg.wait_for_selector(".qty-pick", timeout=60000); await pg.wait_for_timeout(3000)
        if await pg.locator(".sell-exp").count():
            await pg.locator(".sell-exp > summary").click()
            await pg.locator(".sell-exp label input").fill("14"); await pg.wait_for_timeout(300)
            box = await pg.locator(".net-box").inner_text()
            ok(money(box)[0] == 14000, f"coconut: 1,000 nuts x ₹14 = ₹14,000 ({box.splitlines()[0]!r})")
        else:
            body = await pg.locator("main").inner_text()
            ok(not re.search(r"kg", (await pg.locator(".qty-total").inner_text()) if await pg.locator(".qty-total").count() else ""), "coconut: count not turned into kg; no local price so no total")
        ok(not errs, f"coconut: no page errors {errs[:1]}")
        await ctx.close()

        # 5. rice mill with several products
        ctx, pg, errs = await page(b, roles={"active": "mill", "list": ["mill"], "chosen": True}, path="#/biz")
        await pg.wait_for_selector(".biz .out-row", timeout=60000)
        tabs = await pg.locator(".tabbar .tab").all_inner_texts()
        ok([x.strip() for x in tabs] == ["Mill", "Markets", "Stock", "Me"] and await pg.locator(".mic-top").count() == 1, f"mill: role navigation + microphone {tabs}")
        await pg.evaluate("document.querySelectorAll('details.mill-setup').forEach(d => d.open = true)")
        await pg.get_by_label("Type of processing").select_option("rice")
        await pg.locator(".qty-stepper input").fill("100")      # nothing assumed: the mill types its quantity
        await pg.get_by_label("Purchase price of raw material", exact=True).select_option("__own")
        await pg.locator("input[placeholder='Type price per quintal']").fill("2300")
        await pg.get_by_label("Process loss (%)").fill("2")
        for i, (pc, pr) in enumerate([(62, 4000), (8, 2200), (7, 1800), (21, 300)]):
            await pg.locator(".out-row").nth(i).locator("input.num").fill(str(pc)); await pg.locator(".out-price").nth(i).locator("input").fill(str(pr))
        await pg.wait_for_timeout(400)
        out = await pg.locator(".patti").inner_text()
        ok("Break-even purchase price" in out and re.search(r"Break-even purchase price\s*₹", out) is not None, "mill: break-even purchase price shown")
        ok(await pg.locator(".tbl.sens td").count() == 25, "mill: 5x5 sensitivity grid")
        await pg.locator(".out-row").nth(0).locator("input.num").fill("70"); await pg.wait_for_timeout(300)
        ok("more than 100%" in await pg.locator(".patti").inner_text(), "mill: mass balance over 100% refused")
        await layout_ok(pg, "mill")
        ok(not errs, f"mill: no page errors {errs[:1]}")
        await ctx.close()

        # 6. returning trader opens straight into the workspace; trader: two mandis after transport
        ctx, pg, errs = await page(b, roles={"active": "trader", "list": ["trader"], "chosen": True}, path="#/biz", ask=True)
        await pg.wait_for_selector(".role-picker", timeout=30000)
        ok("Trader" in await pg.locator(".role-btn.on").inner_text() and await pg.locator(".biz").count() == 0,
           "guest opening the app again (even at #/biz): asked for the role, last choice highlighted")
        await pg.locator(".role-btn.on").click(); await pg.wait_for_timeout(1500)
        ok("#/biz" in pg.url and await pg.locator(".role-picker").count() == 0, f"after choosing: trader workspace ({pg.url[-6:]})")
        await pg.wait_for_selector(".biz-mk, .biz .legs, .biz p.small", timeout=60000); await pg.wait_for_timeout(3000)
        await pg.locator(".qty-stepper input").fill("50")
        legs = pg.locator(".leg")
        if await legs.count() >= 2:
            await pg.get_by_label("Buying price", exact=True).select_option("__own")
            await pg.locator("input[placeholder='Type price per quintal']").fill("2000")
            for i, tr in [(0, "6000"), (1, "1000")]:
                await legs.nth(i).locator("input[type=checkbox]").check()
                await legs.nth(i).locator("input").nth(1).fill(tr)
            await pg.wait_for_timeout(300)
            out = await pg.locator(".patti").inner_text()
            ok(len(re.findall(r"₹", out)) >= 4 and "Not a guaranteed profit" in out, "trader: two mandis ranked by net margin after transport, no risk-free claim")
        else:
            ok(False, "trader: fewer than two paddy mandis with prices in 30 days")
        await layout_ok(pg, "trader")
        ok(not errs, f"trader: no page errors {errs[:1]}")
        await ctx.close()

        # 7. buyer: delivered prices
        ctx, pg, errs = await page(b, roles={"active": "buyer", "list": ["buyer"], "chosen": True}, path="#/biz")
        await pg.wait_for_selector(".biz .legs", timeout=60000); await pg.wait_for_timeout(2000)
        await pg.locator(".qty-stepper input").fill("20")
        await pg.locator(".leg").first.locator("input[type=checkbox]").check()
        await pg.locator(".leg").first.locator("input").nth(1).fill("800")
        await pg.get_by_label("From whom").fill("Rice mill offer"); await pg.get_by_label("Price per quintal", exact=True).fill("2100")
        await pg.wait_for_timeout(300)
        out = await pg.locator(".patti").inner_text()
        ok("indicative mandi price" in out and "offer you typed" in out and "transport not entered" in out, "buyer: indicative vs offer labelled; missing transport flagged")
        ok(not errs, f"buyer: no page errors {errs[:1]}")
        await ctx.close()

        # 8. FPO (guest): quantity only from member contributions; shared costs add up exactly; paid status; statements
        ctx, pg, errs = await page(b, roles={"active": "fpo", "list": ["fpo"], "chosen": True}, path="#/biz")
        await pg.wait_for_selector(".biz", timeout=60000); await pg.wait_for_timeout(1500)
        tabs = await pg.locator(".tabbar .tab").all_inner_texts()
        ok([x.strip() for x in tabs] == ["Home", "Members", "Sales", "Markets", "Me"], f"FPO tabs (Markets added for the person who sells for everyone) {tabs}")
        ok(await pg.locator(".qty-pick").count() == 0 and "0 kg" in await pg.locator("main").inner_text(), "FPO: no separate quantity; total comes from members (0 kg before any)")
        await pg.locator(".tabbar .tab", has_text="Members").click(); await pg.wait_for_timeout(800)
        # works without an account, as the page says (kept on this phone); signing in is offered before the first entry
        main = await pg.locator("main").inner_text()
        ok(await pg.get_by_label("Member", exact=True).count() == 1 and "kept on this phone only" in main and await pg.locator("main a", has_text="Sign in").count() >= 1,
           "FPO guest: member form shown, with 'kept on this phone only' and a sign-in link before the first entry")
        ok("Paddy" in await pg.locator(".card", has_text="Member contributions").inner_text(), "FPO Members: says which crop it shows")
        await pg.get_by_label("Member", exact=True).fill("Ravi"); await pg.get_by_label("Quantity", exact=True).fill("12")
        await pg.get_by_label("Quantity unit", exact=True).select_option("quintal")
        await pg.get_by_role("button", name="Add member quantity").click(); await pg.wait_for_timeout(500)
        ok("Ravi" in await pg.locator("main").inner_text() and "1,200 kg" in await pg.locator("main").inner_text(), "FPO guest: member added through the form (12 q = 1,200 kg)")
        await pg.get_by_role("button", name="Edit Ravi").click(); await pg.wait_for_timeout(300)
        await pg.get_by_label("Member", exact=True).fill("Ravi Kumar"); await pg.get_by_role("button", name="Save", exact=True).click(); await pg.wait_for_timeout(500)
        ok("Ravi Kumar" in await pg.locator("main").inner_text() and "1,200 kg" in await pg.locator("main").inner_text(), "FPO guest: a member on this phone can be edited")
        # older phone-only records (without an id) still work beside the new one: 12 q + 800 kg + 1 kg
        await pg.evaluate("""localStorage.setItem('biz:fpo:local', JSON.stringify([...JSON.parse(localStorage.getItem('biz:fpo:local')||'[]'),
            {member_name:'Lakshmi',qty_kg:800,qty_label:'800 kg',crop:'Paddy'},{member_name:'Suresh',qty_kg:1,qty_label:'1 kg',crop:'Paddy'}]))""")
        await pg.reload(); await pg.wait_for_selector(".biz", timeout=60000); await pg.wait_for_timeout(1200)
        ok("2,001 kg" in await pg.locator("main").inner_text(), "FPO: 12 q + 800 kg + 1 kg = 2,001 kg")
        await pg.locator(".tabbar .tab", has_text="Sales").click(); await pg.wait_for_timeout(800)
        await pg.get_by_label("Selling price", exact=True).select_option("__own")
        await pg.locator("input[placeholder='Type price per quintal']").fill("2300")
        await pg.locator(".chip", has_text="Other cost").last.click()
        row = pg.locator(".exp-row").last
        await row.locator("input").first.fill("Lorry"); await row.locator("input.num").fill("5000")
        await pg.wait_for_timeout(400)
        cells = await pg.locator(".print-area .settle-row").all_inner_texts()
        shares = [money(c)[2] for c in cells]          # net, gross, cost share
        ok(len(cells) == 3 and abs(sum(shares) - 5000) < 1e-6, f"FPO: shares {shares} add up to ₹5,000 exactly")
        await pg.locator(".paid input").first.check(); await pg.wait_for_timeout(200)
        ok(await pg.locator(".paid input").first.is_checked(), "FPO: paid status can be marked")
        ok(await pg.get_by_role("button", name="Download settlement (CSV)").count() == 1 and await pg.get_by_role("button", name="Print statement").count() == 1, "FPO: CSV and printable statement")
        ok(not errs, f"FPO: no page errors {errs[:1]}")
        await ctx.close()

        # 8a. saved calculations (guest, on the phone): save, list, rename, reopen
        ctx, pg, errs = await page(b, roles={"active": "buyer", "list": ["buyer"], "chosen": True}, path="#/biz")
        pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await pg.wait_for_selector(".biz .legs", timeout=60000); await pg.wait_for_timeout(1500)
        await pg.locator(".qty-stepper input").fill("20"); await pg.locator(".leg").first.locator("input[type=checkbox]").check(); await pg.wait_for_timeout(300)
        await pg.get_by_role("button", name=re.compile("Save this calculation")).click(); await pg.wait_for_timeout(400)
        ok("Saved on this phone" in await pg.locator("main").inner_text(), "saved calculation: guest save kept on this phone")
        await pg.goto(URL + "#/saved"); await pg.wait_for_selector(".saved-row", timeout=20000)
        ok(await pg.locator(".saved-row").count() == 1 and "Cheapest delivered" in await pg.locator(".saved-row").inner_text(), "saved list shows the calculation with its result")
        await pg.get_by_role("button", name=re.compile("Copy")).first.click(); await pg.wait_for_timeout(400)
        ok(await pg.locator(".saved-row").count() == 2, "duplicate works")
        await pg.get_by_role("button", name=re.compile("Delete|Remove")).first.click(); await pg.wait_for_timeout(400)
        ok(await pg.locator(".saved-row").count() == 1, "delete works")
        await pg.evaluate("localStorage.setItem('biz:buyer:qty', JSON.stringify({n: 1, u: 'quintal'}))")
        await pg.get_by_role("button", name=re.compile("Open")).first.click(); await pg.wait_for_timeout(2500)
        ok("#/biz" in pg.url and await pg.locator(".qty-stepper input").input_value() == "20", "reopen restores the saved inputs (20 quintals)")
        ok(not errs, f"saved: no page errors {errs[:1]}")
        await ctx.close()

        # 8c. assistant: follow-up keeps the crop; weather; asks which crop when unclear; district crops in the chooser
        ctx, pg, errs = await page(b, sel={"crop": "Paddy", "place": "748", "district": "West Godavari"}, roles=farmer, path="#/ask")
        await pg.wait_for_selector(".ask-form input", timeout=30000)
        async def ask(q):
            await pg.locator(".ask-form input").fill(q); await pg.locator(".ask-form button[type=submit]").click(); await pg.wait_for_timeout(3500)
            return await pg.locator("main").inner_text()
        await ask("maize price today")
        body = await ask("and in Guntur?")
        ok("Maize" in body and "Guntur" in body, "assistant: follow-up 'and in Guntur?' keeps Maize")
        body = await ask("will it rain this week?")
        # the same copy of the data the app uses (lib/data.ts pickBase: the newer of the bundled and the published index)
        has_week = await pg.evaluate("""Promise.all([fetch(location.href.split('#')[0] + 'data/index.json').then(r => r.json()).catch(() => null),
            fetch('https://shreyashsp25.github.io/sell-now-or-store-andhra/data/index.json').then(r => r.json()).catch(() => null)])
            .then(([l, r]) => { const d = r && (!l || r.generated_at > l.generated_at) ? r : l;
                                return d ? !!Object.values(d.weather?.districts ?? {}).find(w => w && w.week) : null; })""")
        if has_week is False:   # this build's weekly forecast could not be fetched: the assistant must say so, not invent one
            ok("No weather data" in body and "°C" not in body, f"assistant: no weekly forecast in this build -> says so: {body[:90]!r}")
        else:
            ok("this week" in body and "°C" in body, "assistant: weather answer from the app's weather data")
        await ask("should I sell now?")
        ok("Maize" in (await pg.locator(".ask-und").inner_text()), "assistant: 'should I sell now?' uses the crop of the conversation")
        await pg.goto(URL + "#/"); await pg.wait_for_selector(".crop-current", timeout=60000); await pg.wait_for_timeout(2000)
        await pg.locator(".crop-current").click(); await pg.wait_for_timeout(400)
        ok("Most traded in Eluru" in await pg.locator(".sheet").inner_text(), "crop chooser: most traded crops of the farmer's district")
        ok(not errs, f"assistant: no page errors {errs[:1]}")
        await ctx.close()

        # 8b. Prices tab never picks a district for a fresh business guest
        ctx, pg, errs = await page(b, roles={"active": "buyer", "list": ["buyer"], "chosen": True}, path="#/prices")
        await pg.wait_for_timeout(5000)
        ok(not re.search(r"Ananthapuramu|Anantapur", (await pg.locator(".card").first.inner_text())), "Prices: no district chosen for a fresh guest")
        await ctx.close()

        # 9. Telugu role switching from the profile
        ctx, pg, errs = await page(b, lang="te", roles=farmer, path="#/profile")
        await pg.wait_for_selector(".role-picker", timeout=30000)
        await pg.locator(".role-btn", has_text="వ్యాపారి").click(); await pg.wait_for_timeout(1500)
        tabs = await pg.locator(".tabbar .tab").all_inner_texts()
        body = await pg.locator("main").inner_text()
        ok(tabs[0].strip() == "వ్యాపారం" and "#/biz" in pg.url, f"Telugu: switching to trader opens the work screen {tabs}")
        ok(len(re.findall(r"[\u0C00-\u0C7F]", body)) > 150, "Telugu: workspace text in Telugu")
        await pg.goto(URL + "#/profile"); await pg.wait_for_selector(".role-picker")
        await pg.locator(".role-btn", has_text="రైతు").first.click(); await pg.wait_for_timeout(1000)
        ok((await pg.locator(".tabbar .tab").all_inner_texts())[0].strip() == "హోమ్", "Telugu: back to farmer")
        ok(not any("Admin" in t or "అడ్మిన్" in t for t in await pg.locator(".tabbar .tab").all_inner_texts()), "role switch never shows Admin")
        await layout_ok(pg, "profile te")
        ok(not errs, f"Telugu switch: no page errors {errs[:1]}")
        await ctx.close()
        await b.close()

    # 10. privacy: anonymous API sees no private rows
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_ANON_KEY")
    if url and key:
        for tb in ["saved_calcs", "fpo_orgs", "fpo_members", "fpo_records"]:
            rq = urllib.request.Request(f"{url}/rest/v1/{tb}?select=*&limit=5", headers={"apikey": key})
            try: body = json.loads(urllib.request.urlopen(rq).read()); denied = body == []
            except urllib.error.HTTPError as e: denied = e.code in (401, 403)
            ok(denied, f"privacy: anonymous read of {tb} refused or empty")
    print(f"\n{sum(c for c, _ in res)}/{len(res)} passed")
    sys.exit(0 if all(c for c, _ in res) else 1)

asyncio.run(main())
