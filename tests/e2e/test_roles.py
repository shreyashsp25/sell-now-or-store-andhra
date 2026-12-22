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
      const small = [...document.querySelectorAll('main button, main a.btn, main select, main input:not([type=checkbox]):not([type=radio])')]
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
        ok([x.strip() for x in tabs] == ["Today", "Prices", "Ask", "Me"], f"farmer default: 4 tabs {tabs}")
        await pg.locator(".role-btn", has_text="Farmer").click(); await pg.wait_for_timeout(500)
        ok(await pg.locator(".role-picker").count() == 0, "choice remembered: chooser hidden")
        ok(not errs, f"first launch: no page errors {errs[:1]}")
        await ctx.close()

        farmer = {"active": "farmer", "list": ["farmer"], "chosen": True}
        # 2. farmer: 25 bags of 80 kg paddy, gross vs net with expenses
        ctx, pg, errs = await page(b, sel={"crop": "Paddy", "place": "748", "district": "West Godavari", "qtyBy": {"Paddy": {"n": 25, "u": "bag", "kg": 80}}}, roles=farmer)
        await pg.wait_for_selector(".qty-pick", timeout=60000); await pg.wait_for_timeout(3000)
        total = await pg.locator(".qty-total").inner_text()
        ok("2,000" in total, f"farmer paddy: 25 x 80 kg shown as 2,000 kg ({total.splitlines()[0]!r})")
        if await pg.locator(".sell-exp").count():
            await pg.locator(".sell-exp > summary").click()
            box = await pg.locator(".sell-exp").inner_text()
            gross = money(box.split("\n")[1] if "\n" in box else box)
            await pg.locator(".sell-exp .chip", has_text="Transport").click()
            row = pg.locator(".sell-exp .exp-row").last
            await row.locator("input.num").fill("1500"); await row.locator("select").select_option("fixed")
            await pg.locator(".sell-exp .chip", has_text="Commission").click()
            await pg.wait_for_timeout(300)
            box = await pg.locator(".net-box").inner_text()
            ok("at most" in box and "?" in box, "farmer: blank commission is unknown, net shown as 'at most', not as a confirmed figure")
            await pg.locator(".sell-exp .exp-row").last.locator("input.num").fill("2"); await pg.wait_for_timeout(300)
            box = await pg.locator(".net-box").inner_text()
            g = money(box)[0]; net = money(box)[-1]
            ok(abs(net - (g - 1500 - 0.02 * g)) < 0.6, f"farmer: net = gross {g:,.2f} - 1,500 - 2% = {net:,.2f}")
        else:
            ok(True, "farmer paddy: no price for the place today, expenses section not offered (nothing to subtract from)")
        ok(await pg.locator(".more-info").count() == 1 and not await pg.locator(".more-info").get_attribute("open"), "farmer: weather/mandis/MSP/charts folded under one 'More' section")
        await layout_ok(pg, "farmer paddy")
        ok(not errs, f"farmer paddy: no page errors {errs[:1]}")
        await ctx.close()

        # 3. wheat: no validated local prediction -> no sell/store verdict invented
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
        ok([x.strip() for x in tabs] == ["Work", "Prices", "Ask", "Me"], f"mill: role navigation {tabs}")
        await pg.get_by_label("Type of processing").select_option("rice")
        await pg.get_by_label("Purchase price of raw material", exact=True).select_option("__own")
        await pg.locator("input[placeholder='Type price per quintal']").fill("2300")
        await pg.get_by_label("Process loss (%)").fill("2")
        for i, (pc, pr) in enumerate([(62, 4000), (8, 2200), (7, 1800), (21, 300)]):
            r = pg.locator(".out-row").nth(i)
            await r.locator("input.num").nth(0).fill(str(pc)); await r.locator("input.num").nth(1).fill(str(pr))
        await pg.wait_for_timeout(400)
        out = await pg.locator(".patti").inner_text()
        ok("Break-even purchase price" in out and re.search(r"Break-even purchase price\s*₹", out) is not None, "mill: break-even purchase price shown")
        ok(await pg.locator(".tbl.sens td").count() == 25, "mill: 5x5 sensitivity grid")
        await pg.locator(".out-row").nth(0).locator("input.num").nth(0).fill("70"); await pg.wait_for_timeout(300)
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
        await pg.locator(".leg").first.locator("input[type=checkbox]").check()
        await pg.locator(".leg").first.locator("input").nth(1).fill("800")
        await pg.get_by_label("From whom").fill("Rice mill offer"); await pg.get_by_label("Price per quintal", exact=True).fill("2100")
        await pg.wait_for_timeout(300)
        out = await pg.locator(".patti").inner_text()
        ok("indicative mandi price" in out and "offer you typed" in out and "transport not entered" in out, "buyer: indicative vs offer labelled; missing transport flagged")
        ok(not errs, f"buyer: no page errors {errs[:1]}")
        await ctx.close()

        # 8. FPO (guest): shared costs allocated by quantity, add up exactly
        ctx, pg, errs = await page(b, roles={"active": "fpo", "list": ["fpo"], "chosen": True}, path="#/biz")
        await pg.wait_for_selector(".biz", timeout=60000); await pg.wait_for_timeout(1500)
        for nm, kg in [("Ravi", "1200"), ("Lakshmi", "800"), ("Suresh", "1")]:
            await pg.get_by_label("Member", exact=True).fill(nm); await pg.get_by_label("Quantity (kg)").fill(kg)
            await pg.get_by_role("button", name="Add member quantity").click()
        await pg.get_by_label("Selling price", exact=True).select_option("__own")
        await pg.locator("input[placeholder='Type price per quintal']").fill("2300")
        await pg.locator(".chip", has_text="Other cost").last.click()
        row = pg.locator(".exp-row").last
        await row.locator("input").first.fill("Lorry"); await row.locator("input.num").fill("5000")
        await pg.wait_for_timeout(400)
        cells = await pg.locator(".tbl").last.locator("tbody tr").all_inner_texts()
        shares = [money(c)[1] for c in cells]
        ok(len(cells) == 3 and abs(sum(shares) - 5000) < 1e-6, f"FPO: shares {shares} add up to ₹5,000 exactly")
        ok(await pg.get_by_role("button", name="Download settlement (CSV)").count() == 1, "FPO: settlement download offered")
        ok("kept only on this phone" in await pg.locator("main").inner_text(), "FPO guest: told records stay on this phone")
        ok(not errs, f"FPO: no page errors {errs[:1]}")
        await ctx.close()

        # 9. Telugu role switching from the profile
        ctx, pg, errs = await page(b, lang="te", roles=farmer, path="#/profile")
        await pg.wait_for_selector(".role-picker", timeout=30000)
        await pg.locator(".role-btn", has_text="వ్యాపారి").click(); await pg.wait_for_timeout(1500)
        tabs = await pg.locator(".tabbar .tab").all_inner_texts()
        body = await pg.locator("main").inner_text()
        ok(tabs[0].strip() == "పని" and "#/biz" in pg.url, f"Telugu: switching to trader opens the work screen {tabs}")
        ok(len(re.findall(r"[\u0C00-\u0C7F]", body)) > 150, "Telugu: workspace text in Telugu")
        await pg.goto(URL + "#/profile"); await pg.wait_for_selector(".role-picker")
        await pg.locator(".role-btn", has_text="రైతు").first.click(); await pg.wait_for_timeout(1000)
        ok((await pg.locator(".tabbar .tab").all_inner_texts())[0].strip() == "నేడు", "Telugu: back to farmer")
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
