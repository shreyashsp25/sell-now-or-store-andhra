"""Part 3.5B on the real database (no mocks): Rice + Sona Masuri in Guntur shows the best verified quote with its
level, place and date, never as Guntur's price; BPT 5204 in Visakhapatnam has today's local price; Telugu; 360 px."""
import asyncio, json, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "https://shreyashsp25.github.io/sell-now-or-store-andhra/"
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
async def open_with(b, sel, lang="en"):
    ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script(f"localStorage.setItem('lang','{lang}');localStorage.setItem('selection', JSON.stringify({json.dumps(sel)}))")
    await pg.goto(URL); await pg.wait_for_selector(".vp-current", timeout=60000)
    return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx, pg, errs = await open_with(b, {"crop": "Rice", "place": "506", "varieties": {"Rice": "sona-masuri"}})
        try: await pg.wait_for_selector(".finder .finder-best, .finder p", timeout=30000)
        except Exception: pass
        await pg.wait_for_timeout(1500)
        t = await pg.locator(".finder").inner_text() if await pg.locator(".finder").count() else ""
        lvl = await pg.locator(".finder").get_attribute("data-level") if t else None
        ok("Sona Masuri" in t and "no recent price in Guntur" in t, f"says there is no recent price in Guntur: {t[:120]!r}")
        ok(lvl in ("C", "D", "F"), f"best quote is labelled non-local (level {lvl})")
        ok(("not local" in t) or ("old, not today's" in t) or ("not your district" in t), "the label says it is not a local / not today's price")
        ok("Showing the price of all Rice varieties" in await pg.locator(".tier-box").inner_text(), "the general price is labelled as all varieties")
        if await pg.locator(".finder button", has_text="Compare other mandis").count():
            await pg.locator(".finder button", has_text="Compare other mandis").click(); await pg.wait_for_timeout(400)
            ok(await pg.locator(".finder .near-list li").count() >= 1, "compare lists other verified quotes")
        await pg.locator(".finder button", has_text="Tell me when a price comes").click(); await pg.wait_for_timeout(300)
        w = await pg.evaluate("localStorage.getItem('varWatch')")
        ok(w and "sona-masuri" in w and "506" in w, f"notify stores the watch on the phone: {w}")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap {issues}")
        ok(not errs, f"no page errors {errs}")
        await ctx.close()
        # Prompt 2: the mandi label "B P T" states no number, so it is its own variety ("bpt"), never BPT 5204
        ctx, pg, errs = await open_with(b, {"crop": "Rice", "place": "520", "varieties": {"Rice": "bpt"}})
        await pg.wait_for_timeout(5000)
        live = await pg.locator(".live-line").all_inner_texts()
        ok(any("BPT" in x or "Visakhapatnam" in x for x in live) or await pg.locator(".var-tag").count() == 1, f"BPT (label) Visakhapatnam: own variety price: {live[:1]}")
        ok(await pg.locator(".finder").count() == 0, "no 'no price' finder when the local variety price exists")
        await ctx.close()
        ctx, pg, errs = await open_with(b, {"crop": "Rice", "place": "520", "varieties": {"Rice": "bpt5204"}})
        await pg.wait_for_timeout(5000)
        live = " ".join(await pg.locator(".live-line").all_inner_texts())
        ok("B P T" not in live, f"BPT 5204 never shows the unnumbered 'B P T' rows as its own price: {live[:80]}")
        await ctx.close()
        ctx, pg, errs = await open_with(b, {"crop": "Rice", "place": "506", "varieties": {"Rice": "sona-masuri"}}, "te")
        try: await pg.wait_for_selector(".finder .finder-best, .finder p", timeout=30000)
        except Exception: pass
        await pg.wait_for_timeout(1500)
        t = await pg.locator(".finder").inner_text() if await pg.locator(".finder").count() else ""
        ok("ధర" in t, f"Telugu finder: {t[:80]!r}")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"Telugu no overlap {issues}")
        await pg.screenshot(path="finder_te.png", full_page=False)
        await ctx.close()
        # Part 3.5C item A: Alur Sanna's newest quote is from 2011, so it must not be shown as the answer.
        ctx, pg, errs = await open_with(b, {"crop": "Rice", "place": "506", "varieties": {"Rice": "alur-sanna"}})
        try: await pg.wait_for_selector(".finder .finder-none, .finder .finder-best", timeout=30000)
        except Exception: pass
        await pg.wait_for_timeout(1000)
        ok(await pg.locator(".finder .finder-best").count() == 0, "a 2011 quote is not shown as the price")
        ok("Price currently unavailable" in (await pg.locator(".finder").inner_text() if await pg.locator(".finder").count() else ""), "says 'Price currently unavailable'")
        old = pg.locator(".finder details.finder-old")
        ok(await old.count() == 1 and not await old.evaluate("e => e.open"), "the old quote is folded inside history details")
        if await old.count():
            await old.locator("summary").click(); await pg.wait_for_timeout(200)
            ok("2011" in await old.inner_text(), "opening the details shows the dated 2011 quote")
        issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"stale case no overlap {issues}")
        ok(not errs, f"no page errors {errs}")
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
