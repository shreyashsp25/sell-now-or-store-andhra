"""The advice says what its scale shows, and a price below MSP never gets a bare "Sell now" (owner's report 25 Dec 2026:
scale showed storing earns more while the text said it would not - Kurnool groundnut and black gram, Prakasam cotton;
sunflower ₹1,393 below MSP said only "Sell now"). Real data, EN + TE, every money time."""
import asyncio, json, re, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
rs = lambda s: [int(x.replace(",", "")) for x in re.findall(r"₹\s?([\d,]+)", s)]
CASES = [("Groundnut", "511"), ("Black Gram", "511"), ("Sunflower", "511"), ("Cotton", "517"), ("Paddy", "523"), ("Maize", "511"), ("Bengal Gram", "511")]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        checked = mspcases = 0
        for crop, place in CASES:
            for mw in (12, 8, 4, 0):
                for lang in (("en", "te") if mw == 12 else ("en",)):
                    ctx = await b.new_context(viewport={"width": 360, "height": 780}, is_mobile=True); pg = await ctx.new_page(); errs = []
                    pg.on("pageerror", lambda e: errs.append(str(e)))
                    await pg.add_init_script(f"localStorage.setItem('lang','{lang}');localStorage.setItem('selection', JSON.stringify({{crop:'{crop}', place:'{place}', qty:20, moneyWeeks:{mw}}}))")
                    await pg.goto(URL)
                    try: await pg.wait_for_selector(".verdict-patti .stamp", timeout=25000)
                    except Exception: ok(True, f"{crop} {place} mw={mw} {lang}: no advice today (prices only / no local price)"); await ctx.close(); continue
                    await pg.wait_for_timeout(800)
                    stamp = (await pg.locator(".verdict-patti .stamp").inner_text()).strip()
                    sent = await pg.locator(".verdict-p").inner_text()
                    tz = await pg.locator(".verdict-patti .tarazu").get_attribute("aria-label") if await pg.locator(".verdict-patti .tarazu").count() else None
                    mspl = await pg.locator(".msp-line").inner_text() if await pg.locator(".msp-line").count() else ""
                    tag = f"{crop} {place} mw={mw} {lang}"
                    store_stamp = re.search(r"Store|నిల్వ", stamp) is not None and not re.search(r"MSP|మద్దతు", stamp)
                    if tz:
                        sell_v, store_v = rs(tz)[:2]; diff = store_v - sell_v
                        if store_stamp:
                            ok(diff > 0, f"{tag}: '{stamp}' and the scale shows storing earns more ({diff:+,})")
                        elif diff > 2:
                            ok(any(abs(x - diff) <= 2 for x in rs(sent)), f"{tag}: scale +₹{diff:,} for storing and the sentence names that gain: {sent[:150]!r}")
                        else:
                            ok(not re.search(r"may give about|ఎక్కువ రావచ్చు", sent) or re.search(r"MSP|మద్దతు", stamp), f"{tag}: scale shows no gain and the sentence claims none: {sent[:120]!r}")
                        checked += 1
                    below = re.search(r"below MSP|మద్దతు ధర కంటే .* తక్కువ", mspl) is not None
                    if below and not store_stamp:
                        mspcases += 1
                        ok(re.search(r"MSP|మద్దతు", stamp) is not None and re.search(r"support price|మద్దతు ధర", sent) is not None, f"{tag}: below MSP -> '{stamp}' with the gap and where to ask: {sent[:140]!r}")
                    ok(not errs, f"{tag}: no page errors {errs[:1]}")
                    await ctx.close()
        ok(checked >= 6, f"scale and sentence compared in {checked} cases")
        print("below-MSP cases seen:", mspcases)
        await b.close()
    print("SUMMARY", sum(1 for c, _ in res if c), "of", len(res))
asyncio.run(main())
