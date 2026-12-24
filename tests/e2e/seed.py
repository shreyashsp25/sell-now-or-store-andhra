"""Shared seeding for the older e2e suites (written before Prompt 5's onboarding).
The app now asks for the role on each visit (guests) and never picks a district for the farmer.
These suites test other things, so this module seeds what a returning farmer already chose:
role = farmer (this visit), and `place` = the current district for the old district the suite sets
(the same mapping as currentForOld in web/src/lib/geo.ts). Import it before launching the browser:  import seed
"""
import json
from playwright.async_api import Browser, BrowserContext, Page

OLD_TO_LGD = {"Chittoor": "503", "Kadapa": "504", "YSR Kadapa": "504", "Vizianagaram": "521", "Anantapuramu": "502", "Anantapur": "502", "Chittor": "503", "Cuddapah": "504", "East Godavari": "505", "Guntur": "506", "Krishna": "510", "Kurnool": "511", "Nellore": "515", "Prakasam": "517", "Srikakulam": "519", "Vijayanagaram": "521", "Visakhapatnam": "520", "West Godavari": "523"}

ROLE = ("(()=>{try{if(!localStorage.getItem('roles'))localStorage.setItem('roles',JSON.stringify({active:'farmer',list:['farmer'],chosen:true}));"
        "sessionStorage.setItem('roleSession','1')}catch(e){}})()")
PLACE = ("(()=>{try{const M=%s;const s=JSON.parse(localStorage.getItem('selection')||'null');"
         "if(s&&s.district&&!s.place&&M[s.district]){s.place=M[s.district]}"
         # the advice now waits for "how much" and "when do you need the money": a returning farmer has answered both
         "if(s&&s.qty==null&&!s.qtyBy){s.qty=20}if(s&&s.moneyWeeks==null){s.moneyWeeks=12}"
         "if(s)localStorage.setItem('selection',JSON.stringify(s))}catch(e){}})()") % json.dumps(OLD_TO_LGD)

_ctx_add, _page_add = BrowserContext.add_init_script, Page.add_init_script
async def _ctx_add_init(self, script=None, path=None):
    await _ctx_add(self, script=script, path=path); await _ctx_add(self, script=PLACE)
async def _page_add_init(self, script=None, path=None):
    await _page_add(self, script=script, path=path); await _page_add(self, script=PLACE)
BrowserContext.add_init_script, Page.add_init_script = _ctx_add_init, _page_add_init

_new_ctx = Browser.new_context
async def _new_context(self, *a, **kw):
    ctx = await _new_ctx(self, *a, **kw); await _ctx_add(ctx, script=ROLE); await _ctx_add(ctx, script=PLACE); return ctx
Browser.new_context = _new_context
_new_page = Browser.new_page
async def _new_page_(self, *a, **kw):
    pg = await _new_page(self, *a, **kw); await _ctx_add(pg.context, script=ROLE); await _ctx_add(pg.context, script=PLACE); return pg
Browser.new_page = _new_page_

# Cards the old suites read (weather, MSP, price movement, best mandi, alerts, storage details) now sit under the
# farmer's "More" section, closed by default (tested in test_roles / test_journeys). Open it here like a farmer tapping it.
OPEN_MORE = ("(()=>{const o=()=>document.querySelectorAll('details.more-sec:not([data-seeded]),details.in-more:not([data-seeded])')"
             ".forEach(d=>{d.open=true;d.dataset.seeded='1'});"
             "addEventListener('DOMContentLoaded',()=>{o();new MutationObserver(o).observe(document.body,{childList:true,subtree:true})})})()")
async def _new_context2(self, *a, **kw):
    ctx = await _new_context(self, *a, **kw); await _ctx_add(ctx, script=OPEN_MORE); return ctx
Browser.new_context = _new_context2
async def _new_page2(self, *a, **kw):
    pg = await _new_page_(self, *a, **kw); await _ctx_add(pg.context, script=OPEN_MORE); return pg
Browser.new_page = _new_page2
