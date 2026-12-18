"""Shared helper: choose a display unit through the compact unit button + sheet (components/UnitPicker.tsx)."""
async def open_units(pg):
    await pg.locator(".up-current").first.click()
    await pg.wait_for_selector(".sheet", timeout=5000)
    return pg.locator(".sheet")

async def choose_unit(pg, unit, kg=None, close=True):
    sh = await open_units(pg)
    await sh.get_by_role("radio", name=unit, exact=True).click()
    if kg is not None:
        await sh.locator(".unit-kg input").fill(str(kg))
    await pg.wait_for_timeout(300)
    if close:
        await sh.get_by_role("button", name="Done").click()
        await pg.wait_for_timeout(300)
    return sh
