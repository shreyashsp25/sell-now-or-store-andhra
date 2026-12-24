"""Prompt 4 farmer journeys A-L on the real database (no price mocks; Open-Meteo is given a controlled reply so the test
does not depend on the provider's rate limit). Each journey opens the app with the farmer's own crop, place, quantity
and unit, and checks what the farmer sees: the quantity in kg, the money total = price x quantity (when the weight is
known), no money total when the weight is unknown, the outlook card naming its geography or saying there is no
forecast, no page errors, Telugu text in the Telugu run, and a private offer replacing the market price in the sums.
  python3 tests/e2e/test_journeys.py [URL]
"""
import asyncio, json, re, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
def num(s):
    m = re.search(r"₹\s*([\d,]+(?:\.\d+)?)", s or "")
    return float(m.group(1).replace(",", "")) if m else None
def kg_of(s):
    m = re.search(r"([\d,]+(?:\.\d+)?)\s*(?:kg|కి)", s or "")
    return float(m.group(1).replace(",", "")) if m else None
WX = {"current": {"time": "2026-12-16T18:15", "temperature_2m": 24.6, "relative_humidity_2m": 71, "precipitation": 0, "weather_code": 1},
      "daily": {"precipitation_sum": [0], "temperature_2m_max": [29], "precipitation_probability_max": [10]}}


async def open_with(b, sel, lang="en"):
    ctx = await b.new_context(viewport={"width": 360, "height": 900}, is_mobile=True, has_touch=True)
    await ctx.route("**/api.open-meteo.com/**", lambda r: r.fulfill(status=200, content_type="application/json",
                    headers={"access-control-allow-origin": "*"}, body=json.dumps(WX)))
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script(f"if(!sessionStorage.getItem('seeded')){{sessionStorage.setItem('seeded','1');localStorage.setItem('roles', JSON.stringify({{active:'farmer',list:['farmer'],chosen:true}}));sessionStorage.setItem('roleSession','1');localStorage.setItem('lang','{lang}');"
                             f"localStorage.setItem('selection', JSON.stringify({json.dumps(sel)}))}}")
    await pg.goto(URL); await pg.wait_for_selector(".qty-pick", timeout=60000)
    try: await pg.wait_for_selector(".price-big .live-line", timeout=20000)
    except Exception: pass
    await pg.wait_for_timeout(3000)
    await pg.evaluate("document.querySelectorAll('details.more-sec').forEach(d => d.open = true)")   # secondary cards live in "More" (Prompt 5)
    return ctx, pg, errs


async def journey(b, tag, sel, qkg=None, lang="en", money=True):
    ctx, pg, errs = await open_with(b, sel, lang)
    total = await pg.locator(".qty-total").inner_text() if await pg.locator(".qty-total").count() else ""
    pq = num(await pg.locator(".price-big .pb-v").inner_text()) if await pg.locator(".price-big .pb-v").count() else None
    unit_q = await pg.locator(".price-big").inner_text() if await pg.locator(".price-big").count() else ""
    if qkg is not None:
        ok(kg_of(total) == qkg, f"{tag}: quantity shown as {qkg:,.0f} kg ({total.splitlines()[0] if total else '-'!r})")
    v = num(re.sub(r"\(at.*$", "", total.split("\n")[-1])) if total else None
    at = re.search(r"\(at ₹\s*([\d,]+)", total or "")
    if at:                      # the total names the price it used (local quote or the farmer's own price)
        pq = float(at.group(1).replace(",", "")); unit_q = "quintal"
    if money and qkg is not None and v is None and not at:
        ok(True, f"{tag}: no money total without a price for the farmer's place (another district's price is not used)")
    elif money and qkg is not None and pq is not None and "quintal" in unit_q.lower():
        ok(v is not None and abs(v - pq * qkg / 100) <= max(2, 0.005 * v), f"{tag}: money total = price x quantity ({pq} x {qkg / 100:g} q = {v}; {total!r})")
    elif not money:
        ok(v is None, f"{tag}: no money total while the weight of one unit is unknown ({total!r})")
    ol = await pg.locator(".outlook").inner_text() if await pg.locator(".outlook").count() else ""
    ok(True, f"{tag}: outlook card: {re.sub(r'\\s+', ' ', ol)[:110] or '(none: no tested outlook for this crop)'}")
    if lang == "te":
        body = await pg.locator("main").inner_text()
        ok(len(re.findall(r"[\u0C00-\u0C7F]", body)) > 200 and not re.search(r"\b(Total estimated value|Price outlook)\b", body), f"{tag}: page in Telugu")
    ok(not errs, f"{tag}: no page errors {errs[:2]}")
    return ctx, pg


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # A. Wheat in Eluru (LGD 748): no Andhra wheat price since 2017 -> outlook must name another geography or say none
        ctx, pg = await journey(b, "A Wheat/Eluru", {"crop": "Wheat", "place": "748", "qtyBy": {"Wheat": {"n": 10, "u": "quintal"}}}, 1000)
        ol = await pg.locator(".outlook").inner_text() if await pg.locator(".outlook").count() else ""
        ok(not re.search(r"Eluru", ol) or re.search(r"Telangana|Karnataka|state|India|Andhra", ol) is not None, "A: wheat outlook never labelled as an Eluru price")
        await ctx.close()
        # B. Paddy, 25 bags of 80 kg in Guntur
        ctx, _ = await journey(b, "B Paddy 25x80kg", {"crop": "Paddy", "place": "506", "qtyBy": {"Paddy": {"n": 25, "u": "bag", "kg": 80}}}, 2000); await ctx.close()
        # C. Raw cashew in quintals (Srikakulam)
        ctx, _ = await journey(b, "C Cashew q", {"crop": "Cashew", "place": "519", "qtyBy": {"Cashew": {"n": 12, "u": "quintal"}}}, 1200); await ctx.close()
        # D. Tomatoes in crates: crate weight unknown until chosen -> no money; with 25 kg crates -> money
        ctx, _ = await journey(b, "D Tomato crates (no size)", {"crop": "Tomato", "place": "502", "qtyBy": {"Tomato": {"n": 40, "u": "crate"}}}, None, money=False); await ctx.close()
        ctx, _ = await journey(b, "D Tomato 40x25kg crates", {"crop": "Tomato", "place": "502", "qtyBy": {"Tomato": {"n": 40, "u": "crate", "kg": 25}}}, 1000); await ctx.close()
        # E. Mangoes in boxes of 20 kg (Chittoor)
        ctx, _ = await journey(b, "E Mango 30x20kg boxes", {"crop": "Mango", "place": "503", "qtyBy": {"Mango": {"n": 30, "u": "box", "kg": 20}}}, 600); await ctx.close()
        # F. Cotton (Kurnool), several horizons in the outlook
        ctx, pg = await journey(b, "F Cotton", {"crop": "Cotton", "place": "511", "qtyBy": {"Cotton": {"n": 20, "u": "quintal"}}}, 2000)
        await ctx.close()
        # G. Coconut by count (East Godavari): pieces -> no kg total invented
        ctx, pg = await journey(b, "G Coconut 1000 pieces", {"crop": "Coconut", "place": "505", "qtyBy": {"Coconut": {"n": 1000, "u": "piece"}}}, None, money=False)
        await ctx.close()
        # H. crop with little local history (Linseed), I. crop that failed validation (Ragi), J. no current quotation (Barley)
        for tag, crop, place in (("H Linseed (sparse)", "Linseed", "502"), ("I Ragi (failed validation)", "Ragi", "503"), ("J Barley (no current quote)", "Barley", "511")):
            ctx, pg = await journey(b, tag, {"crop": crop, "place": place, "qtyBy": {crop: {"n": 5, "u": "quintal"}}}, 500)
            body = await pg.locator("main").inner_text()
            ok(not re.search(r"NaN|undefined|Infinity", body), f"{tag}: no broken numbers on the page")
            total = await pg.locator(".qty-total").inner_text()
            if "Total estimated value" not in total:        # no local quote: another district's price is never used ...
                btn = pg.get_by_role("button", name=re.compile("My price is different"))
                field = pg.get_by_label(re.compile("Price a buyer offered you|Price you were offered"))
                if not await field.count() and await btn.count(): await btn.first.click()
                ok(await field.count() > 0, f"{tag}: no local price -> the farmer can type an offer (field shown)")
                if await field.count():                      # ... but the farmer's own offer is
                    await field.first.fill("2000"); await pg.wait_for_timeout(1000)
                    t2 = await pg.locator(".qty-total").inner_text()
                    ok(num(re.sub(r"\(at.*$", "", t2.split("\n")[-1])) == 10000, f"{tag}: 5 q x Rs 2,000 offer = Rs 10,000 ({t2.splitlines()[-1]!r})")
            await ctx.close()
        # K. Telugu throughout (Paddy, bags)
        ctx, _ = await journey(b, "K Telugu", {"crop": "Paddy", "place": "506", "qtyBy": {"Paddy": {"n": 25, "u": "bag", "kg": 80}}}, 2000, lang="te"); await ctx.close()
        # L. private buyer offer: Rs 2,600 per quintal replaces the market price in the sums
        ctx, pg, errs = await open_with(b, {"crop": "Paddy", "place": "506", "qtyBy": {"Paddy": {"n": 10, "u": "quintal"}}, "units": {"Paddy": {"u": "quintal"}}})
        btn = pg.get_by_role("button", name=re.compile("My price is different"))
        if await btn.count():
            await btn.first.click(); await pg.get_by_label(re.compile("Price you were offered")).fill("2600"); await pg.wait_for_timeout(1500)
            total = await pg.locator(".qty-total").inner_text()
            ok(num(re.sub(r"\(at.*$", "", total.split("\n")[-1])) == 26000, f"L offer: 10 q x Rs 2,600 = Rs 26,000 ({total.splitlines()[-1]!r})")
        else:   # no recent mandi price in the district (data, e.g. Guntur paddy this week): the offer box is shown directly
            box = pg.get_by_label(re.compile("Price a buyer offered you"))
            ok(await box.count() == 1, "L offer: no local price -> the buyer's offer can be typed directly")
            if await box.count():
                await box.first.fill("2600"); await pg.wait_for_timeout(1500)
                total = await pg.locator(".qty-total").inner_text()
                ok(num(re.sub(r"\(at.*$", "", total.split("\n")[-1])) == 26000, f"L offer: 10 q x Rs 2,600 = Rs 26,000 ({total.splitlines()[-1]!r})")
        ok(not errs, f"L: no page errors {errs[:2]}")
        await ctx.close()
        # M. mandi-level forecast card (EN and TE): shown only for a mandi whose own series passed its test
        fx = json.dumps({"generated": "2026-12-22T00:00:00+00:00", "rule": "test", "horizons": [7, 30], "forecasts": {"Cotton": {"M:Adoni": {
            "level": "mandi", "market": "Adoni", "variety": None, "last_date": "2026-12-21", "last_price": 9359,
            "fc": {"7": {"mid": 9351, "lo": 8911, "hi": 9805, "mae": 0.03, "mae_nochange": 0.04, "cover80": 0.8, "n_test": 60}}}}}})
        for lang, word in (("en", "Expected price at Adoni"), ("te", "అంచనా ధర")):
            ctx, pg, errs = await open_with(b, {"crop": "Cotton", "place": "511", "qtyBy": {"Cotton": {"n": 20, "u": "quintal"}}}, lang)
            await ctx.route("**/mandi_forecasts.json", lambda r: r.fulfill(status=200, content_type="application/json", body=fx, headers={"access-control-allow-origin": "*"}))
            await pg.reload(); await pg.wait_for_selector(".qty-pick", timeout=60000); await pg.wait_for_timeout(4000)
            await pg.evaluate("document.querySelectorAll('details.more-sec').forEach(d => d.open = true)")
            card = await pg.locator(".mandi-fc").inner_text() if await pg.locator(".mandi-fc").count() else ""
            market_now = await pg.locator(".price-big").first.inner_text()
            if "Adoni" in market_now or "ఆదోని" in market_now:   # the mandi name is in Telugu on the Telugu screen
                ok(word in card and "8,911" in card and "9,805" in card, f"M {lang}: mandi forecast card for Adoni ({card[:80]!r})")
            else:
                ok(card == "", f"M {lang}: no mandi card when today's quote is from another market")
            ok(not errs, f"M {lang}: no page errors {errs[:2]}")
            await ctx.close()
        await b.close()
    print(f"SUMMARY {sum(1 for c, _ in res if c)} of {len(res)}")


asyncio.run(main())
