"""Prompt 3: verified market signals card on Today (real data from public.market_signals), English and Telugu, 360 px,
no overlap; nothing shown for a crop without verified signals; no price changed by a signal."""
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
            ctx, pg, errs = await open_with(b, {"crop": "Paddy", "place": "506"}, lang)
            await pg.wait_for_timeout(4000)
            card = pg.locator(".sig-list")
            n = await card.locator(".sig").count()
            ok(n >= 1, f"{lang} Paddy: verified signals shown ({n})")
            if n:
                txt = await card.inner_text()
                ok(("USDA" in txt or "World Bank" in txt) if lang == "en" else ("USDA" in txt or "ప్రపంచ బ్యాంకు" in txt), f"{lang}: source named in the sentence: {txt[:120]!r}")
                ok("{" not in txt, f"{lang}: no unfilled placeholders")
                await pg.locator(".sig-more").click()
                src = await pg.locator(".sig-src").inner_text()
                ok("2026" in src, f"{lang}: details show source and date: {src[:100]!r}")
            issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"{lang}: no overlap {issues}")
            ok(not errs, f"{lang}: no page errors {errs}")
            await pg.screenshot(path=f"/tmp/signals_{lang}.png", full_page=True)
            await ctx.close()
        ctx, pg, errs = await open_with(b, {"crop": "Bhindi", "place": "506"}, "en")
        await pg.wait_for_timeout(4000)
        ok(await pg.locator(".sig-list").count() == 0, "crop with no verified signal: no card")
        await ctx.close()
        await b.close()
    print(f"SUMMARY {sum(1 for c, _ in res if c)} of {len(res)}")
asyncio.run(main())
