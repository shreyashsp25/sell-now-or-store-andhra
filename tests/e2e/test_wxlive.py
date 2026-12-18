"""Live weather box: shows current weather (Open-Meteo mocked here), falls back to the weekly forecast offline."""
import asyncio, json, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
MOCK = len(sys.argv) <= 1
res = []
def ok(c, m): res.append((c, m)); print(("PASS " if c else "FAIL ") + m, flush=True)
BODY = {"current": {"time": "2026-12-16T18:15", "temperature_2m": 24.6, "relative_humidity_2m": 71, "precipitation": 0.4, "weather_code": 61},
        "daily": {"precipitation_sum": [6.2], "temperature_2m_max": [29.1], "precipitation_probability_max": [80]}}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for lang, mode in (("en", "live"), ("te", "live"), ("en", "flaky"), ("en", "offline"), ("en", "busy"), ("en", "saved")):
            ctx = await b.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
            calls = []
            async def route(r):
                calls.append(r.request.url)
                if mode == "busy": await r.fulfill(status=429, body="Too many requests")
                elif mode == "offline" or mode == "saved" or (mode == "flaky" and len(calls) == 1): await r.abort()
                else: await r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps(BODY))
            if MOCK or mode in ("offline", "flaky", "busy", "saved"): await ctx.route("**/api.open-meteo.com/**", route)
            pg = await ctx.new_page(); await pg.add_init_script(f"localStorage.setItem('lang','{lang}')")
            if mode == "saved":   # a reading from 2 hours ago, saved on the phone; the server cannot be reached now
                old = dict(BODY["current"], time="2026-01-01T09:00"); w = {"time": old["time"], "t": 30.2, "rh": 55, "rain": 0, "code": 1, "todayRain": 0, "todayMax": 32, "rainChance": 0}
                await pg.add_init_script("localStorage.setItem('liveWeather', JSON.stringify({Kurnool: {at: Date.now() - 2*3600*1000, w: %s}}))" % json.dumps(w))
            await pg.goto(URL); await pg.wait_for_selector(".wx", timeout=60000)
            try: await pg.wait_for_selector(".wx-temp", timeout=25000 if mode != "offline" else 1)
            except Exception: pass
            if mode in ("offline", "busy"): await pg.wait_for_timeout(14000 if mode == "offline" else 4000)
            txt = await pg.locator(".wx").inner_text()
            if mode == "live":
                ok(await pg.locator(".wx-temp").count() == 1, f"{lang}: live temperature shown: {txt[:120]!r}")
                if MOCK:
                    ok("25°C" in txt and ("Raining" in txt or "వర్షం పడుతోంది" in txt) and "80%" in txt and "18:15" in txt, f"{lang}: sky, rain chance, time")
                    ok(len(calls) == 1 and "latitude=" in calls[0], f"{lang}: one request for the district {calls[:1]}")
            elif mode == "busy":
                ok(await pg.locator(".wx-temp").count() == 0 and len(calls) == 1 and "not available right now" in txt, f"server says too many requests -> asks only once ({len(calls)}), weekly forecast shown")
            elif mode == "saved":
                ok("30°C" in txt and "checked at 09:00" in txt, f"saved reading shown with its time: {txt[:110]!r}")
            elif mode == "flaky":
                ok(await pg.locator(".wx-temp").count() == 1 and len(calls) == 2, f"first try fails -> asks again and shows live weather ({len(calls)} tries)")
            else:
                ok(await pg.locator(".wx-temp").count() == 0 and "not available right now" in txt and "This week" in txt, f"offline: weekly forecast still shown: {txt[:100]!r}")
                ok(await pg.locator(".verdict-patti").count() == 1, "offline weather does not stop the advice")
            iss = await pg.evaluate(open("audit.js").read()); ok(not iss, f"{lang} {mode}: no overlap {iss}")
            await pg.locator(".wx").screenshot(path=f"wx_{lang}_{mode}.png")
            await ctx.close()
        await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
