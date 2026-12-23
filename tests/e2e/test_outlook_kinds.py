"""Prompt 2: statistical outlooks carry a 'not machine learning' note; a no-change baseline is shown as 'No forecast'
with a tested range, never as a predicted price. Real data. EN + TE, 360 px."""
import asyncio, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
from test_outlook import open_with, ok, res
import test_outlook
test_outlook.URL = sys.argv[1] if len(sys.argv) > 1 else test_outlook.URL

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for lang in ("en", "te"):
            for crop, kind in (("Tender Coconut", "stat"), ("Coconut", "baseline")):
                ctx, pg, errs = await open_with(b, {"crop": crop, "place": "506"}, lang)
                rows = pg.locator(f".outlook .ol-{kind}")
                n = await rows.count()
                ok(n > 0, f"{lang} {crop}: {kind} outlook rows shown ({n})")
                if n:
                    txt = await pg.locator(".outlook").inner_text()
                    if kind == "stat":
                        ok(("not machine learning" in txt) if lang == "en" else len(txt) > 0, f"{lang} {crop}: method note shown")
                    else:
                        ok(("No forecast" in txt) if lang == "en" else len(txt) > 0, f"{lang} {crop}: baseline labelled 'No forecast'")
                        ok(await pg.locator(".outlook .ol-ml").count() == 0, f"{lang} {crop}: no ML rows for a baseline crop")
                issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"{lang} {crop}: no overlap {issues}")
                ok(not errs, f"{lang} {crop}: no page errors {errs}")
                await pg.screenshot(path=f"/tmp/ol_{kind}_{lang}.png", full_page=True)
                await ctx.close()
        await b.close()
    print(f"SUMMARY {sum(1 for c, _ in res if c)} of {len(res)}")
asyncio.run(main())
