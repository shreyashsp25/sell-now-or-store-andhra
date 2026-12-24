"""Weather strip, storage costs card, own rent, storage-rent form (insert mocked: nothing written to the real table)."""
import asyncio, json, random, sys
import seed  # returning farmer: role chosen this visit + own district (see seed.py)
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
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        sent = []
        async def rent_route(r):
            if r.request.method == "POST":
                sent.append(json.loads(r.request.post_data or "{}")); await r.fulfill(status=201, content_type="application/json", body="[]")
            else: await r.continue_()
        await pg.route("**/rest/v1/storage_rents*", rent_route)
        try:
            await pg.goto(URL); await pg.wait_for_selector("text=Choose your language", timeout=30000)
            await pg.get_by_role("button", name="English").click()
            await pg.wait_for_selector(".login-top", timeout=60000); await pg.locator(".login-top").click()
            await pg.get_by_role("tab", name="New account").click()
            await pg.get_by_label("Your name").fill("Storage Test")
            await pg.get_by_label("Mobile number").fill(mobile)
            await pg.get_by_label("PIN (6 numbers)").fill("246813")
            await pg.locator("select").first.select_option("West Godavari")   # a district with a recent paddy price
            await pg.locator(".check input").check()
            await pg.get_by_role("button", name="Create my account").click()
            await pg.wait_for_selector(".qty-stepper input", timeout=60000); await pg.wait_for_timeout(1500)
            await pg.locator(".qty-pick > .qty-unit select").select_option("quintal"); await pg.locator(".qty-stepper input").fill("20")   # the farmer's two answers
            await pg.get_by_role("radio", name="Can wait 3 months").click()
            await pg.wait_for_selector(".verdict-patti", timeout=60000); await pg.wait_for_timeout(1500)
            if await pg.locator(".guide .btn").count(): await pg.locator(".guide .btn").click()
            wx = pg.locator(".wx")
            ok(await wx.count() == 1, "weather strip shown")
            txt = await wx.inner_text()
            ok("Weather in West Godavari" in txt and "This week" in txt and "°C" in txt and "Open-Meteo" in txt, f"weather for the district with attribution: {txt[:90]!r}")
            card = pg.locator(".card", has_text="Storage costs here")
            ok(await card.count() == 1, "storage costs card shown")
            ctext = await card.inner_text()
            ok("a month" in ctext and "Rent" in ctext, "loss this season and rent shown")
            # choose the warehouse: official CWC rent
            await pg.locator(".choice", has_text="Warehouse").click(); await pg.wait_for_timeout(500)
            ctext = await card.inner_text()
            ok("published rate" in ctext and "₹10" in ctext, f"warehouse uses the published rent ₹10: {ctext[:160]!r}")
            stamp0 = await pg.locator(".verdict-patti").inner_text()
            await card.get_by_role("button", name="✏️ My rent is different").click()
            await card.get_by_label("Rent (₹ per quintal a month)").fill("5000")
            ok(await card.get_by_role("button", name="Save").is_disabled(), "rent above 1000 is refused")
            await card.get_by_label("Rent (₹ per quintal a month)").fill("300")
            await card.get_by_role("button", name="Save").click(); await pg.wait_for_timeout(600)
            ctext = await card.inner_text()
            ok("the rent you told" in ctext and "₹300" in ctext, "own rent used")
            stamp1 = await pg.locator(".verdict-patti").inner_text()
            ok("Sell" in stamp1, f"very high rent -> advice to sell: {stamp1[:40]!r}")
            await pg.screenshot(path="storage_card.png", full_page=True)
            issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap on Today {issues}")
            await pg.reload(); await pg.wait_for_selector(".verdict-patti", timeout=60000); await pg.wait_for_timeout(800)
            ok("₹300" in await pg.locator(".card", has_text="Storage costs here").inner_text(), "own rent remembered after reload")
            await pg.locator(".card", has_text="Storage costs here").get_by_role("button", name="Use the usual rent").click(); await pg.wait_for_timeout(400)
            ok("published rate" in await pg.locator(".card", has_text="Storage costs here").inner_text(), "back to the usual rent")
            # tell a rent
            await pg.get_by_role("link", name="tell the storage rent").click()
            await pg.wait_for_selector("#rent"); await pg.wait_for_timeout(800)
            form = pg.locator("#rent")
            ok(await form.locator(".choice").count() >= 1, "rent form lists paid storage options")
            await form.locator("select").nth(1).select_option("Guntur")
            await form.get_by_label("Place / storage name (optional)").fill("Prathipadu")
            await form.get_by_label("Rent (₹ per quintal a month)").fill("15")
            await form.get_by_role("button", name="📣 Send").click(); await pg.wait_for_timeout(1500)
            ok(len(sent) == 1 and sent[0].get("district") == "Guntur" and sent[0].get("rent_rs_q") == 15 and sent[0].get("option") == "Warehouse", f"rent report sent {sent}")
            await form.locator("select").first.select_option("Dry chillies"); await pg.wait_for_timeout(300)
            ok("Cold storage" in await form.locator(".choices").inner_text(), "chilli: cold storage option")
            await pg.screenshot(path="rent_form.png", full_page=True)
            issues = await pg.evaluate(open("audit.js").read()); ok(not issues, f"no overlap on Report {issues}")
            ok(not errors, f"no page errors {errors}")
        finally:
            await pg.goto(URL + "#/profile"); await pg.get_by_role("button", name="🗑️ Delete my account").click()
            await pg.get_by_label("DELETE").fill("DELETE"); await pg.get_by_role("button", name="Delete forever").click()
            await pg.wait_for_selector("text=all your data are deleted", timeout=20000); print("test account deleted")
            await b.close()
    print("SUMMARY", sum(o for o, _ in res), "of", len(res))
asyncio.run(main())
