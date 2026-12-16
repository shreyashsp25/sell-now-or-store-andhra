"""
Sell Now or Store?  A mandi-style decision helper for Andhra Pradesh farmers (25 crops).

Run from the fds folder (Anaconda Prompt):
    python -m streamlit run dashboard/app.py

Reads the files made by Notebooks 2-6 in ../data. Nothing is downloaded except the Google fonts
(if there is no internet, the page still works with normal fonts). No paid hosting is needed.

Simple version: 4 inputs, 4 tabs. Tab 1 forecasts from any date and price a farmer types in.
Design idea: the page looks like a real APMC mandi - a painted signboard, an LED price board,
a chalkboard rate card, a tarazu (balance scale), jute sacks, a trader's patti (receipt)
and a khata (ledger book). The numbers behind them are exactly the ones from Notebooks 5 and 6.
"""
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st
import streamlit.components.v1 as components
from sklearn.ensemble import HistGradientBoostingRegressor

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
sys.path.insert(0, str(ROOT / "notebooks"))
from apconfig import CROPS, CROP_GROUP, PERISHABLE, STORABLE  # noqa: E402  (one list of crops for notebooks and app)
sys.path.insert(0, str(Path(__file__).resolve().parent))
import db  # noqa: E402  (accounts and database)
import pages_account as acct  # noqa: E402  (login, records, price reports, profile, admin)
import live  # noqa: E402  (live Agmarknet prices from Supabase)
H = np.array([4, 8, 12])
MONTHS_STORED = H / 4.345
MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

# mandi palette: jute sacks, soil, leaves, maize gold, red onion, chalkboard, receipt paper
JUTE, SOIL, LEAF, GOLD, ONION_RED = "#C8A96B", "#4A2E1E", "#3E7C3A", "#E0A526", "#A8325A"
BOARD, PAPER, BRICK, CREAM, MUTED = "#1F3B2D", "#FFFBEF", "#B23A2E", "#F5ECD7", "#8A7A62"
CHILLI_RED = "#B8282E"
GROUP_COLOR = {"Cereal": "#B07C00", "Pulse": "#6B4E9B", "Oilseed": "#9C7A1A", "Fibre": "#7D7468", "Spice": CHILLI_RED,
               "Sugar": "#8D5A2B", "Bulb and tuber": ONION_RED, "Vegetable": "#2F7D4F", "Fruit": "#5E8F35"}
TELUGU = {"Paddy": "వరి", "Rice": "బియ్యం", "Maize": "మొక్కజొన్న", "Jowar": "జొన్న", "Bengal Gram": "శనగలు",
          "Black Gram": "మినుములు", "Red Gram": "కందులు", "Groundnut": "వేరుశనగ", "Sunflower": "పొద్దుతిరుగుడు",
          "Castor Seed": "ఆముదం గింజలు", "Cotton": "పత్తి", "Turmeric": "పసుపు", "Dry Chillies": "ఎండు మిర్చి",
          "Ajwain": "వాము", "Jaggery": "బెల్లం", "Onion": "ఉల్లిపాయ", "Potato": "బంగాళాదుంప", "Tomato": "టమాటా",
          "Brinjal": "వంకాయ", "Green Chilli": "పచ్చి మిర్చి", "Cabbage": "క్యాబేజీ", "Ridge Gourd": "బీరకాయ",
          "Cluster Beans": "గోరుచిక్కుడు", "Lemon": "నిమ్మకాయ", "Lime": "నిమ్మ (లైమ్)"}
EMOJI = {"Cereal": "🌾", "Pulse": "🫘", "Oilseed": "🌻", "Fibre": "☁️", "Spice": "🌶️", "Sugar": "🟫",
         "Bulb and tuber": "🧅", "Vegetable": "🥬", "Fruit": "🍋"}


def crop_color(crop):
    return GROUP_COLOR[CROP_GROUP[crop]]


# storage presets: the same scenarios as Notebook 6 (loss % per month, rent Rs/q/month, interest % per year)
STORAGE_SETS = {
    "Durable": {"Home storage in bags": dict(loss=1.5, rent=0.0, rate=7.0),
                "Warehouse": dict(loss=0.5, rent=10.0, rate=7.0),
                "Poor home storage": dict(loss=3.0, rent=0.0, rate=7.0)},
    "Dry chillies": {"Cold storage": dict(loss=0.5, rent=60.0, rate=7.0),
                     "Farm storage": dict(loss=3.0, rent=0.0, rate=7.0)},
    "Onion": {"Farm ventilated storage": dict(loss=10.0, rent=5.0, rate=7.0),
              "Well-managed storage": dict(loss=5.0, rent=15.0, rate=7.0),
              "Cold storage": dict(loss=1.25, rent=50.0, rate=7.0)},
    "Potato": {"Cold storage": dict(loss=1.0, rent=30.0, rate=7.0),
               "Farm heap": dict(loss=6.0, rent=0.0, rate=7.0)},
}


def storage_options(crop):
    kind = {"Dry Chillies": "Dry chillies", "Onion": "Onion", "Potato": "Potato"}.get(crop, "Durable")
    opts = dict(STORAGE_SETS[kind])
    opts["No costs (price effect only)"] = dict(loss=0.0, rent=0.0, rate=0.0)
    return opts


st.set_page_config(page_title="Sell Now or Store? | Andhra Pradesh Mandi Desk", page_icon="🌾", layout="wide",
                   initial_sidebar_state="collapsed")

# ------------------------------------------------------------------ look and feel
FONTS = ("https://fonts.googleapis.com/css2?family=Rozha+One&family=Mukta:wght@400;600;800"
         "&family=VT323&family=Kalam:wght@400;700&family=Courier+Prime:wght@400;700"
         "&family=Baloo+Tammudu+2:wght@600;800&display=swap")

CSS = f"""
@import url('{FONTS}');
:root {{ --jute:{JUTE}; --soil:{SOIL}; --leaf:{LEAF}; --gold:{GOLD}; --board:{BOARD}; --brick:{BRICK}; }}
.stApp {{
  background-color:#EFE2C4;
  background-image:
    repeating-linear-gradient(45deg, rgba(110,80,30,.045) 0 2px, transparent 2px 7px),
    repeating-linear-gradient(-45deg, rgba(110,80,30,.045) 0 2px, transparent 2px 7px);
}}
.stApp, .stApp p, .stApp li, .stApp label, .stApp input, .stApp [data-testid="stMarkdownContainer"] {{ font-family:'Mukta', 'Baloo Tammudu 2', 'Segoe UI', sans-serif; }}
[data-testid="stIconMaterial"], [class*="material-symbols"], [data-testid="stExpanderToggleIcon"] {{ font-family:'Material Symbols Rounded' !important; }}
.stApp p, .stApp li {{ color:{SOIL}; font-size:1.02rem; }}
[data-testid="stHeader"] {{ background:transparent; }}
.block-container {{ padding-top:1.4rem; max-width:1380px; }}

/* ---------- sidebar = chalkboard on a wooden frame ---------- */
[data-testid="stSidebar"] {{
  background-color:{BOARD};
  background-image: radial-gradient(rgba(255,255,255,.05) 1px, transparent 1px),
                    linear-gradient(160deg, rgba(255,255,255,.04), rgba(0,0,0,.18));
  background-size: 5px 5px, 100% 100%;
  border-right: 12px solid #7A4E2D;
  box-shadow: inset -3px 0 0 #A06A3C, 4px 0 14px rgba(0,0,0,.25);
}}
[data-testid="stSidebar"] p, [data-testid="stSidebar"] label, [data-testid="stSidebar"] span,
[data-testid="stSidebar"] div {{ color:#F4EFDF; }}
[data-testid="stSidebar"] label p {{ font-family:'Kalam', 'Baloo Tammudu 2', cursive !important; font-size:1.05rem; color:#F4EFDF; }}
[data-testid="stSidebar"] [data-baseweb="select"] > div,
[data-testid="stSidebar"] input,
[data-testid="stSidebar"] [data-testid="stNumberInput"] button {{
  background:#2C4E3C !important; color:#F4EFDF !important; border-color:rgba(244,239,223,.35) !important;
}}
[data-testid="stSidebar"] svg {{ fill:#F4EFDF; }}
.chalk-h {{ font-family:'Kalam', 'Baloo Tammudu 2', cursive; font-size:1.55rem; color:#FFF8DC; margin:.6rem 0 .1rem;
           border-bottom:2px dashed rgba(255,248,220,.45); padding-bottom:.15rem; }}
.chalk-h small {{ font-family:'Baloo Tammudu 2', sans-serif; font-size:1rem; color:#F2D16B; margin-left:.4rem; }}
.chalk-note {{ font-family:'Kalam', 'Baloo Tammudu 2', cursive; font-size:.92rem; color:#D9E3D2; line-height:1.35; }}

/* ---------- tabs = wooden price tags hanging under the board ---------- */
.stTabs [data-baseweb="tab-list"], .stTabs [role="tablist"] {{ gap:12px; border-bottom:5px solid #7A4E2D; padding-left:4px; }}
.stTabs [role="tab"] {{
  background-color:{JUTE} !important; padding:10px 20px !important;
  background-image: repeating-linear-gradient(90deg, rgba(90,60,20,.12) 0 1px, transparent 1px 4px),
                    repeating-linear-gradient(0deg, rgba(90,60,20,.12) 0 1px, transparent 1px 4px);
  border-radius:12px 12px 0 0; height:auto; cursor:pointer;
  box-shadow: inset 0 -3px 0 rgba(0,0,0,.12);
}}
.stTabs [role="tab"], .stTabs [role="tab"] * {{ font-family:'Rozha One', 'Baloo Tammudu 2', serif !important; font-size:1.12rem; color:{SOIL}; }}
.stTabs [aria-selected="true"] {{ background:{LEAF} !important; }}
.stTabs [aria-selected="true"], .stTabs [aria-selected="true"] * {{ color:#FFF6D6 !important; }}
.stTabs [data-baseweb="tab-highlight"], .stTabs [data-baseweb="tab-border"] {{ display:none; }}

/* ---------- signboard ---------- */
.board {{ position:relative; margin:22px 0 0; border:12px solid #7A4E2D; border-radius:10px;
  box-shadow: 0 0 0 3px #A06A3C, 0 10px 24px rgba(60,35,10,.35);
  background:#1E5A3A;
  background-image: linear-gradient(170deg, rgba(255,255,255,.07), rgba(0,0,0,.15)),
                    repeating-linear-gradient(0deg, rgba(0,0,0,.05) 0 2px, transparent 2px 9px); }}
.board:before, .board:after {{ content:""; position:absolute; top:-34px; width:4px; height:24px;
  background:repeating-linear-gradient(0deg,#5a4a3a 0 4px,#8d7b66 4px 8px); }}
.board:before {{ left:14%; }} .board:after {{ right:14%; }}
.board-in {{ display:flex; align-items:center; justify-content:space-between; gap:18px;
  padding:14px 26px 16px; border:2px dashed rgba(247,208,70,.55); margin:8px; border-radius:4px; }}
.board-txt {{ text-align:center; flex:1; }}
.board-top {{ font-family:'Baloo Tammudu 2', sans-serif; color:#F7D046; letter-spacing:1px; font-size:1.05rem; }}
.board-top b {{ font-family:'Mukta', 'Baloo Tammudu 2'; letter-spacing:4px; color:#FDF1C4; font-weight:800; font-size:.85rem; }}
.board-title {{ font-family:'Rozha One', 'Baloo Tammudu 2', serif; color:#F7D046; font-size:3.4rem; line-height:1.05;
  text-shadow: 3px 3px 0 #6B4A00, 0 0 18px rgba(247,208,70,.25); }}
.board-title span {{ color:#FFFFFF; font-size:2.3rem; text-shadow: 2px 2px 0 #3a3a3a; }}
.board-kn {{ font-family:'Baloo Tammudu 2', sans-serif; color:#FFFFFF; font-size:1.6rem; font-weight:800;
  text-shadow: 2px 2px 0 #0d2e1c; }}
.board-sub {{ color:#DCEBD8 !important; font-size:.98rem !important; margin-top:2px; }}

/* ---------- LED price board ---------- */
.led {{ background:#0B0B08; border:6px solid #3a3a36; border-radius:6px; overflow:hidden; white-space:nowrap;
  box-shadow: inset 0 0 18px rgba(0,0,0,.9), 0 6px 14px rgba(0,0,0,.25); margin:12px 0 18px; position:relative; }}
.led-tag {{ position:absolute; left:0; top:0; bottom:0; z-index:2; background:#B23A2E; color:#FFE9A8;
  font-family:'VT323', 'Baloo Tammudu 2', monospace; font-size:1.5rem; padding:4px 14px; display:flex; align-items:center;
  box-shadow: 6px 0 10px #0B0B08; }}
.led-run {{ display:inline-block; padding:4px 0; animation: ledrun 70s linear infinite;
  font-family:'VT323', 'Baloo Tammudu 2', monospace; font-size:1.6rem; color:#FFB627; text-shadow:0 0 6px rgba(255,182,39,.8);
  background-image: radial-gradient(rgba(255,255,255,.07) 1px, transparent 1px); background-size:3px 3px; }}
.led:hover .led-run {{ animation-play-state:paused; }}
.led-run span {{ margin-right:46px; }}
.led-run .up {{ color:#7CFF6B; text-shadow:0 0 6px rgba(124,255,107,.7); }}
.led-run .dn {{ color:#FF5B4D; text-shadow:0 0 6px rgba(255,91,77,.7); }}
@keyframes ledrun {{ from {{ transform:translateX(0); }} to {{ transform:translateX(-50%); }} }}

/* ---------- section headings painted on a plank ---------- */
.plank {{ display:flex; flex-wrap:wrap; align-items:baseline; column-gap:12px; row-gap:0; margin:22px 0 8px; padding:6px 16px;
  background:linear-gradient(90deg, rgba(122,78,45,.16), rgba(122,78,45,0)); border-left:7px solid {LEAF};
  border-radius:4px; }}
.plank .en {{ font-family:'Rozha One', 'Baloo Tammudu 2', serif; font-size:1.55rem; color:{SOIL}; }}
.plank .kn {{ font-family:'Baloo Tammudu 2', sans-serif; font-size:1.05rem; color:{LEAF}; font-weight:800; }}
.plank .kn {{ white-space:nowrap; }}
.plank .sub {{ font-size:.95rem; color:{MUTED}; }}

/* ---------- chalkboard rate card ---------- */
.rate {{ background:{BOARD}; border:12px solid #7A4E2D; border-radius:8px; padding:16px 22px 14px; color:#F4EFDF;
  box-shadow: 0 0 0 3px #A06A3C, 0 10px 20px rgba(60,35,10,.3);
  background-image: radial-gradient(rgba(255,255,255,.05) 1px, transparent 1px); background-size:5px 5px; }}
.rate .k {{ font-family:'Baloo Tammudu 2'; color:#F2D16B; font-size:1.15rem; font-weight:800; }}
.rate .k span {{ font-family:'Kalam', 'Baloo Tammudu 2'; color:#F4EFDF; font-weight:400; }}
.rate .m {{ font-family:'Kalam', 'Baloo Tammudu 2', cursive; font-size:1.25rem; color:#FFFFFF; }}
.rate .p {{ font-family:'Kalam', 'Baloo Tammudu 2', cursive; font-weight:700; font-size:3.4rem; line-height:1.05; color:#FFFFFF;
  text-shadow: 0 0 2px rgba(255,255,255,.6); }}
.rate .p small {{ font-size:1.15rem; font-weight:400; color:#D9E3D2; }}
.rate .r {{ font-family:'Kalam', 'Baloo Tammudu 2', cursive; font-size:1.05rem; color:#D9E3D2; border-top:2px dashed rgba(255,255,255,.3);
  margin-top:8px; padding-top:6px; }}
.rate .r b {{ color:#FFFFFF; }}
.rate .chip {{ display:inline-block; font-family:'Mukta', 'Baloo Tammudu 2'; font-size:.8rem; padding:1px 8px; border-radius:20px;
  background:rgba(242,209,107,.18); color:#F2D16B; border:1px solid rgba(242,209,107,.5); }}

/* ---------- patti (trader's receipt) ---------- */
.patti {{ background:{PAPER}; position:relative; padding:22px 26px 20px; font-family:'Courier Prime', 'Baloo Tammudu 2', monospace;
  color:#2C2418; box-shadow: 0 8px 18px rgba(60,35,10,.25); border-radius:2px;
  background-image: linear-gradient(rgba(0,0,0,.025) 1px, transparent 1px); background-size:100% 26px;
  -webkit-mask: radial-gradient(circle 7px at 50% 0, transparent 98%, #000) 0 0/22px 100%;
          mask: radial-gradient(circle 7px at 50% 0, transparent 98%, #000) 0 0/22px 100%; }}
.patti * {{ font-family:'Courier Prime', 'Baloo Tammudu 2', monospace !important; color:#2C2418; }}
.patti .hd {{ text-align:center; border-bottom:2px solid #2C2418; padding-bottom:6px; margin-bottom:8px; }}
.patti .hd .kn {{ font-family:'Baloo Tammudu 2', sans-serif !important; font-size:1.1rem; font-weight:800; }}
.patti .hd .t {{ font-size:1.3rem; font-weight:700; letter-spacing:3px; }}
.patti .hd .s {{ font-size:.85rem; }}
.patti .ln {{ display:flex; gap:6px; font-size:.98rem; line-height:1.65; }}
.patti .ln .d {{ flex:1; border-bottom:2px dotted #9b8f78; transform:translateY(-6px); }}
.patti .ln.neg b {{ color:{BRICK}; }}
.patti .ln.tot {{ border-top:2px solid #2C2418; margin-top:4px; padding-top:2px; font-weight:700; }}
.patti .sec {{ margin-top:8px; font-weight:700; text-decoration:underline; font-size:.95rem; }}
.patti .foot {{ display:flex; align-items:center; justify-content:space-between; margin-top:12px; gap:10px; }}
.patti .foot {{ flex-wrap:wrap; }} .patti .sig {{ white-space:nowrap; font-family:'Kalam', 'Baloo Tammudu 2', cursive !important; font-size:1.05rem; color:#26408B !important; }}
.stamp {{ display:inline-block; transform:rotate(-8deg); border:5px double currentColor; border-radius:8px;
  padding:4px 14px; font-family:'Rozha One', 'Baloo Tammudu 2', serif !important; font-size:1.6rem; white-space:nowrap; letter-spacing:2px;
  opacity:.88; animation: stampin .55s cubic-bezier(.2,1.6,.4,1) both; text-align:center; line-height:1.1; }}
.stamp small {{ display:block; font-family:'Courier Prime', 'Baloo Tammudu 2', monospace !important; font-size:.75rem; letter-spacing:1px; }}
.stamp.go {{ color:#1F7A3A !important; }} .stamp.go * {{ color:#1F7A3A !important; }}
.stamp.sell {{ color:{BRICK} !important; }} .stamp.sell * {{ color:{BRICK} !important; }}
@keyframes stampin {{ 0% {{ transform:rotate(-8deg) scale(2.4); opacity:0; }} 100% {{ transform:rotate(-8deg) scale(1); opacity:.88; }} }}
.caution {{ margin-top:10px; padding:8px 12px; background:#FFF1C9; border-left:5px solid {GOLD}; font-size:.92rem; }}

/* ---------- khata (ledger book) ---------- */
.khata {{ background:#FFFDF3; border-radius:4px 10px 10px 4px; box-shadow: -10px 0 0 #8E2A23, 0 10px 22px rgba(60,35,10,.28);
  padding:14px 18px 12px 46px; position:relative; overflow-x:auto; }}
.khata:before {{ content:""; position:absolute; left:34px; top:0; bottom:0; border-left:2px solid #E3A3A3; }}
.khata .kt {{ font-family:'Rozha One', 'Baloo Tammudu 2', serif; font-size:1.35rem; color:#8E2A23; }}
.khata .kt span {{ font-family:'Baloo Tammudu 2'; font-size:1rem; color:{SOIL}; margin-left:8px; }}
.khata table {{ width:100%; border-collapse:collapse; font-size:.95rem; }}
.khata td, .khata th {{ font-family:'Mukta', 'Baloo Tammudu 2', sans-serif; }}
.khata td.num {{ font-family:'Courier Prime', 'Baloo Tammudu 2', monospace; white-space:nowrap; }}
.khata th {{ text-align:left; color:#8E2A23; font-weight:700; border-bottom:2px solid #8E2A23; padding:6px 8px; font-size:.85rem; }}
.khata td {{ border-bottom:1px solid #BFD4EA; padding:6px 8px; color:#2C2418; }}
.khata td.num, .khata th.num {{ text-align:right; }}
.khata .jama {{ color:#1F7A3A; font-weight:700; }}
.khata .naam {{ color:{BRICK}; font-weight:700; }}
.khata tr.hl td {{ background:rgba(224,165,38,.16); font-weight:700; }}
.khata .note {{ font-family:'Kalam', 'Baloo Tammudu 2', cursive; color:#26408B; font-size:.95rem; margin-top:6px; }}

/* ---------- crop inputs = small chalkboard on the page ---------- */
.st-key-inputs {{ background-color:{BOARD}; border:9px solid #7A4E2D; border-radius:10px; padding:4px 18px 12px;
  box-shadow: 0 0 0 3px #A06A3C, 0 8px 18px rgba(60,35,10,.25); margin:6px 0 10px;
  background-image: radial-gradient(rgba(255,255,255,.05) 1px, transparent 1px); background-size:5px 5px; }}
.st-key-inputs p, .st-key-inputs label, .st-key-inputs span {{ color:#F4EFDF; }}
.st-key-inputs label p {{ font-family:'Kalam', 'Baloo Tammudu 2', cursive !important; font-size:1.05rem; color:#F4EFDF; }}
.st-key-inputs [data-baseweb="select"] > div, .st-key-inputs input,
.st-key-inputs [data-testid="stNumberInput"] button {{
  background:#2C4E3C !important; color:#F4EFDF !important; border-color:rgba(244,239,223,.35) !important; }}
.st-key-inputs [data-baseweb="select"] > div div {{ background:transparent !important; }}
.st-key-inputs [data-baseweb="select"] span {{ color:#F4EFDF !important; }}
.st-key-inputs svg {{ fill:#F4EFDF; }}
.st-key-inputs .chalk-h {{ margin-top:.3rem; }}

/* ---------- menu + login ---------- */
[data-testid="stSegmentedControl"] {{ margin:4px 0 6px; }}
[data-testid="stSegmentedControl"] button p {{ font-family:'Rozha One', 'Baloo Tammudu 2', serif !important; font-size:1.02rem; }}
.st-key-cookiejar, .st-key-cookiejar2 {{ display:none; }}
.auth-note {{ text-align:center; margin:10px auto 14px; max-width:620px; font-size:1.05rem; color:{SOIL}; }}
.auth-note span {{ display:block; font-family:'Baloo Tammudu 2', sans-serif; color:{LEAF}; font-weight:800; }}
.stButton button, [data-testid="stFormSubmitButton"] button, [data-testid="stPopover"] button {{ min-height:44px; }}

/* ---------- phones ---------- */
@media (max-width: 640px) {{
  .block-container {{ padding:.4rem .6rem 3rem !important; }}
  .board {{ margin-top:6px; border-width:7px; }}
  .board:before, .board:after {{ display:none; }}
  .board-in {{ padding:8px 6px 10px; margin:5px; gap:4px; }}
  .board-in > div:first-child, .board-in > div:last-child {{ display:none; }}
  .board-top {{ font-size:.8rem; }} .board-top b {{ letter-spacing:2px; font-size:.72rem; }}
  .board-title {{ font-size:2.15rem; }} .board-title span {{ font-size:1.5rem; }}
  .board-kn {{ font-size:1.15rem; }} .board-sub {{ font-size:.85rem !important; }}
  .led {{ margin:8px 0 10px; border-width:4px; }}
  .led-tag {{ font-size:1.05rem; padding:2px 8px; }} .led-run {{ font-size:1.25rem; }}
  .stTabs [data-baseweb="tab-list"], .stTabs [role="tablist"] {{ gap:5px; overflow-x:auto; flex-wrap:nowrap; }}
  .stTabs [role="tab"] {{ padding:6px 10px !important; flex:0 0 auto; }}
  .stTabs [role="tab"], .stTabs [role="tab"] * {{ font-size:.9rem; }}
  .st-key-inputs {{ padding:2px 10px 8px; border-width:6px; }}
  .rate {{ padding:12px 14px 10px; border-width:8px; }} .rate .p {{ font-size:2.4rem; }} .rate .m {{ font-size:1.05rem; }}
  .plank {{ padding:4px 10px; margin:14px 0 6px; }} .plank .en {{ font-size:1.18rem; }} .plank .kn {{ font-size:.92rem; }}
  .patti {{ padding:16px 12px 14px; }} .patti .ln {{ font-size:.9rem; }} .stamp {{ font-size:1.25rem; }}
  .khata {{ padding:10px 10px 10px 30px; }} .khata:before {{ left:20px; }} .khata table {{ font-size:.82rem; }}
  .stApp p, .stApp li {{ font-size:.97rem; }}
  [data-testid="stSegmentedControl"] button p {{ font-size:.88rem; }}
}}


"""

FRAME_CSS = f"""
@import url('{FONTS}');
body {{ margin:0; font-family:'Mukta', 'Baloo Tammudu 2', 'Segoe UI', sans-serif; color:{SOIL}; background:transparent; }}
.sacks {{ display:flex; gap:16px; }}
.sack-card {{ flex:1; background:rgba(255,251,239,.75); border:2px solid #D8C49A; border-radius:14px; padding:10px 12px 12px;
  text-align:center; position:relative; }}
.sack-card.best {{ border:3px solid {LEAF}; background:rgba(234,244,226,.9); box-shadow:0 8px 18px rgba(62,124,58,.22); }}
.tag {{ position:absolute; top:-12px; right:14px; background:{LEAF}; color:#FFF6D6; font-family:'Rozha One', 'Baloo Tammudu 2', serif;
  padding:2px 12px; border-radius:4px; font-size:.95rem; transform:rotate(4deg); box-shadow:0 3px 6px rgba(0,0,0,.2); }}
.big {{ font-family:'Rozha One', 'Baloo Tammudu 2', serif; font-size:2rem; line-height:1; }}
.rng {{ font-size:.9rem; color:{MUTED}; }}
.money {{ font-size:.98rem; margin-top:4px; }}
.money b {{ font-family:'Rozha One', 'Baloo Tammudu 2', serif; font-size:1.15rem; }}
.odds {{ margin-top:6px; font-size:.86rem; color:{SOIL}; }}
.icons {{ display:flex; justify-content:center; gap:2px; margin-top:3px; }}
.pos {{ color:#1F7A3A; }} .neg {{ color:{BRICK}; }}
.scale-wrap {{ text-align:center; }}
.verdict {{ font-family:'Rozha One', 'Baloo Tammudu 2', serif; font-size:1.3rem; margin-top:-6px; }}
@media (max-width: 640px) {{
  .sacks {{ overflow-x:auto; scroll-snap-type:x mandatory; gap:10px; padding-bottom:8px; }}
  .sack-card {{ flex:0 0 74%; scroll-snap-align:center; }}
  .verdict {{ font-size:1.05rem; }}
}}
"""


def md(html):
    # one line, so Streamlit's markdown treats it as raw HTML
    st.markdown(" ".join(l.strip() for l in html.splitlines()), unsafe_allow_html=True)


def frame(html, height):
    page = f"<!doctype html><html><head><meta charset='utf-8'><style>{FRAME_CSS}</style></head><body>{html}</body></html>"
    if hasattr(st, "iframe"):          # newer Streamlit
        st.iframe(page, height=height)
    else:                              # older Streamlit
        components.html(page, height=height)


def plank(en, kn="", sub=""):
    md(f'<div class="plank"><span class="en">{en}</span><span class="kn">{kn}</span><span class="sub">{sub}</span></div>')


def inr(v, sign=False):
    # Indian digit grouping: 6,20,000
    neg = v < 0
    s = str(int(round(abs(v))))
    if len(s) > 3:
        s = re.sub(r"(\d)(?=(\d\d)+$)", r"\1,", s[:-3]) + "," + s[-3:]
    pre = "−" if neg else ("+" if sign else "")
    return f"{pre}₹{s}"


def show_chart(fig):
    # works on both newer and older Streamlit versions
    try:
        st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})
    except Exception:
        st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})


def style(fig, height=380, title=None):
    fig.update_layout(height=height, margin=dict(l=10, r=10, t=56 if title else 20, b=10),
                      title=dict(text=title, font=dict(family="Rozha One, 'Baloo Tammudu 2', serif", size=19, color=SOIL)) if title else None,
                      plot_bgcolor="rgba(255,251,239,.85)", paper_bgcolor="rgba(0,0,0,0)",
                      font=dict(family="Mukta, 'Baloo Tammudu 2', sans-serif", size=13, color=SOIL),
                      legend=dict(orientation="h", yanchor="top", y=-0.14, x=0, bgcolor="rgba(0,0,0,0)"),
                      hoverlabel=dict(font_family="Mukta"))
    fig.update_xaxes(showgrid=True, gridcolor="#E6D7B5", linecolor="#C9B48A", zeroline=False)
    fig.update_yaxes(showgrid=True, gridcolor="#E6D7B5", linecolor="#C9B48A", zeroline=False)
    return fig


# ------------------------------------------------------------------ little drawings (SVG)
def onion_svg(size=56, fill=ONION_RED):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 64 64">'
            f'<path d="M32 3 C33 8 31 12 32 14" stroke="#5E8F35" stroke-width="3" fill="none" stroke-linecap="round"/>'
            f'<path d="M32 12 C29 18 20 21 15 29 C8 41 13 55 32 59 C51 55 56 41 49 29 C44 21 35 18 32 12Z" fill="{fill}"/>'
            f'<path d="M32 15 C27 26 24 40 29 57 M32 15 C37 26 40 40 35 57 M32 15 C21 28 18 43 24 55 M32 15 C43 28 46 43 40 55" '
            f'stroke="rgba(0,0,0,.18)" stroke-width="1.4" fill="none"/>'
            f'<path d="M24 26 C21 31 20 36 21 41" stroke="rgba(255,255,255,.35)" stroke-width="2.5" fill="none" stroke-linecap="round"/>'
            f'<path d="M28 59 l-3 4 M32 59 v4 M36 59 l3 4" stroke="#C9B48A" stroke-width="1.5"/></svg>')


def maize_svg(size=56, fill="#F2C230"):
    dots = "".join(f'<circle cx="{x}" cy="{y}" r="1.7"/>' for y in range(10, 49, 4)
                   for x in range(24, 41, 4) if ((x - 32) / 10) ** 2 + ((y - 28) / 21) ** 2 < 0.9)
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 64 64">'
            f'<ellipse cx="32" cy="28" rx="11" ry="22" fill="{fill}"/>'
            f'<g fill="rgba(160,105,10,.55)">{dots}</g>'
            f'<path d="M32 62 C19 53 15 37 21 17 C24 36 28 48 32 62Z" fill="#5E9E3A"/>'
            f'<path d="M32 62 C45 53 49 37 43 17 C40 36 36 48 32 62Z" fill="#477F2C"/>'
            f'<path d="M32 6 C30 2 27 1 25 2 M32 6 C34 2 37 1 39 2" stroke="#B8935A" stroke-width="1.5" fill="none"/></svg>')


def chilli_svg(size=56, fill=CHILLI_RED):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 64 64">'
            f'<path d="M44 10 C46 6 50 5 53 7" stroke="#4F7F2A" stroke-width="3" fill="none" stroke-linecap="round"/>'
            f'<path d="M38 12 C46 9 51 14 48 22 C42 40 26 54 9 58 C7 58 6 56 8 55 C24 47 33 33 36 18 C36 15 36 13 38 12Z" fill="{fill}"/>'
            f'<path d="M37 13 C41 10 46 11 47 15" stroke="#4F7F2A" stroke-width="4" fill="none" stroke-linecap="round"/>'
            f'<path d="M40 20 C37 32 30 42 20 50" stroke="rgba(255,255,255,.35)" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>')


def produce_svg(size=56, fill="#B07C00"):
    # a simple round produce with a leaf, for crops without their own drawing
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 64 64">'
            f'<circle cx="32" cy="36" r="20" fill="{fill}"/>'
            f'<path d="M32 16 C30 10 34 6 40 6 C40 12 36 16 32 16Z" fill="#5E8F35"/>'
            f'<path d="M24 28 C21 32 21 37 23 41" stroke="rgba(255,255,255,.35)" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>')


def crop_icon(crop, size=56, faded=False):
    if crop == "Onion":
        return onion_svg(size, "#D9CDB8" if faded else ONION_RED)
    if crop in ("Maize", "Paddy", "Jowar"):
        return maize_svg(size, "#E2D9C3" if faded else "#F2C230")
    if crop in ("Dry Chillies", "Green Chilli"):
        return chilli_svg(size, "#E2D2CF" if faded else (CHILLI_RED if crop == "Dry Chillies" else "#3F8F3A"))
    return produce_svg(size, "#E2D9C3" if faded else crop_color(crop))


def sack_svg(label, keep_frac, color):
    # jute sack; the darker grain level shows how much crop is left after storage loss
    body = "M28 52 Q14 120 24 176 Q80 192 136 176 Q146 120 132 52 Q80 62 28 52 Z"
    top = 186 - 128 * keep_frac
    return f"""
    <svg width="150" height="180" viewBox="0 0 160 196">
      <defs>
        <pattern id="weave{label}" width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="{JUTE}"/>
          <path d="M0 3 H6 M3 0 V6" stroke="rgba(90,60,20,.22)" stroke-width="1.2"/>
        </pattern>
        <clipPath id="clip{label}"><path d="{body}"/></clipPath>
      </defs>
      <path d="{body}" fill="url(#weave{label})" stroke="#8C6B3A" stroke-width="2"/>
      <rect x="0" y="{top:.1f}" width="160" height="200" fill="rgba(110,70,25,.30)" clip-path="url(#clip{label})">
        <animate attributeName="y" from="186" to="{top:.1f}" dur="1.1s" fill="freeze"/>
      </rect>
      <path d="M50 52 Q80 34 110 52" fill="none" stroke="#8C6B3A" stroke-width="2"/>
      <path d="M56 46 L46 16 Q80 28 114 16 L104 46 Z" fill="url(#weave{label})" stroke="#8C6B3A" stroke-width="2"/>
      <ellipse cx="80" cy="47" rx="27" ry="5" fill="none" stroke="#6B4A22" stroke-width="4"/>
      <text x="80" y="104" text-anchor="middle" font-family="Rozha One, 'Baloo Tammudu 2', serif" font-size="25" fill="{color}"
            opacity=".9">{label}</text>
      <text x="80" y="126" text-anchor="middle" font-family="Courier Prime, 'Baloo Tammudu 2', monospace" font-size="13" fill="#4A2E1E">WEEKS</text>
      <text x="80" y="160" text-anchor="middle" font-family="Courier Prime, 'Baloo Tammudu 2', monospace" font-size="11.5"
            fill="#4A2E1E">{100 * keep_frac:.0f}% crop left</text>
    </svg>"""


def tarazu_svg(left_val, right_val, right_label, crop):
    # balance scale: the heavier pan (more money) goes down
    diff = (right_val - left_val) / left_val * 100
    ang = float(np.clip(diff * 1.2, -13, 13))
    a = np.radians(ang)
    L, cx, cy = 120, 180, 62
    dxl, dyl = L - L * np.cos(a), -L * np.sin(a)          # how far the left end moves
    dxr, dyr = -(L - L * np.cos(a)), L * np.sin(a)        # how far the right end moves
    coins = "".join(f'<ellipse cx="60" cy="{148 - 5 * i}" rx="17" ry="5" fill="#E8B83A" stroke="#9C7414" stroke-width="1.2"/>'
                    for i in range(5)) + '<text x="60" y="131" text-anchor="middle" font-family="Rozha One" font-size="15" fill="#7a5a10">₹</text>'
    sack = ('<path d="M282 152 Q276 132 284 116 Q300 120 316 116 Q324 132 318 152 Q300 157 282 152Z" fill="#C8A96B" stroke="#8C6B3A" stroke-width="1.5"/>'
            '<path d="M290 116 L286 106 Q300 110 314 106 L310 116" fill="#C8A96B" stroke="#8C6B3A" stroke-width="1.5"/>'
            '<ellipse cx="300" cy="115" rx="11" ry="2.5" fill="none" stroke="#6B4A22" stroke-width="2"/>')

    def pan(x, contents, dx, dy):
        anim = (f'<animateTransform attributeName="transform" type="translate" from="0 0" to="{dx:.2f} {dy:.2f}" '
                f'dur="1.6s" begin="0.2s" fill="freeze" calcMode="spline" keySplines=".25 .1 .25 1" keyTimes="0;1"/>')
        return (f'<g>{anim}'
                f'<path d="M{x} {cy} L{x - 40} 156 M{x} {cy} L{x + 40} 156" stroke="#6B5434" stroke-width="1.6"/>'
                f'{contents}'
                f'<path d="M{x - 48} 154 Q{x} 186 {x + 48} 154 Z" fill="#B7873A" stroke="#7A5420" stroke-width="2"/>'
                f'</g>')

    beam_anim = (f'<animateTransform attributeName="transform" type="rotate" from="0 {cx} {cy}" to="{ang:.2f} {cx} {cy}" '
                 f'dur="1.6s" begin="0.2s" fill="freeze" calcMode="spline" keySplines=".25 .1 .25 1" keyTimes="0;1"/>')
    return f"""
    <svg width="100%" height="250" viewBox="0 0 360 250">
      <path d="M130 240 L230 240 L210 222 L150 222 Z" fill="#7A4E2D"/>
      <rect x="175" y="58" width="10" height="166" fill="#8C5F35"/>
      <path d="M180 30 L170 52 L190 52 Z" fill="#B7873A"/>
      {pan(60, coins, dxl, dyl)}
      {pan(300, sack, dxr, dyr)}
      <g>{beam_anim}
        <rect x="{cx - L - 6}" y="{cy - 5}" width="{2 * L + 12}" height="10" rx="5" fill="#9C6B3A" stroke="#6B4A22" stroke-width="1.5"/>
        <circle cx="{cx}" cy="{cy}" r="9" fill="#E0A526" stroke="#6B4A22" stroke-width="2"/>
        <path d="M{cx} {cy - 6} L{cx} {cy + 26}" stroke="#4A2E1E" stroke-width="3"/>
      </g>
      <text x="60" y="210" text-anchor="middle" font-family="Rozha One, 'Baloo Tammudu 2', serif" font-size="15" fill="#4A2E1E">SELL NOW</text>
      <text x="60" y="228" text-anchor="middle" font-family="Mukta, 'Baloo Tammudu 2', sans-serif" font-size="14" fill="#4A2E1E">{inr(left_val)}</text>
      <text x="300" y="210" text-anchor="middle" font-family="Rozha One, 'Baloo Tammudu 2', serif" font-size="15" fill="#4A2E1E">{right_label.upper()}</text>
      <text x="300" y="228" text-anchor="middle" font-family="Mukta, 'Baloo Tammudu 2', sans-serif" font-size="14" fill="#4A2E1E">{inr(right_val)}</text>
    </svg>"""


# ------------------------------------------------------------------ data
@st.cache_data
def load():
    needed = ["predictions.parquet", "weekly_panel.parquet", "market_month.parquet", "split_info.csv", "storage_settings.csv"]
    missing = [f for f in needed if not (DATA / f).exists()]
    if missing:
        return None, missing
    d = {
        "pred": pd.read_parquet(DATA / "predictions.parquet"),
        "panel": pd.read_parquet(DATA / "weekly_panel.parquet"),
        "mm": pd.read_parquet(DATA / "market_month.parquet"),
        "cuts": pd.read_csv(DATA / "split_info.csv", parse_dates=["cut_week"]).set_index("commodity")["cut_week"],
        "harvest": pd.read_csv(DATA / "storage_settings.csv").set_index("commodity")["harvest_months"]
                     .map(lambda v: [int(m) for m in str(v).split()]),
    }

    # LED board: latest reported price of each crop in its busiest mandi, and the change over the 4 weeks before it
    p = d["panel"]
    items = []
    for crop in CROPS:
        pc = p[(p["commodity"] == crop) & p["price"].notna()]
        if pc.empty:
            continue
        mkt = pc.groupby("market")["n_reports"].sum().idxmax()
        s = pc[pc["market"] == mkt].set_index("week")["price"].sort_index()
        last = s.index[-1]
        before = s[s.index <= last - pd.Timedelta(weeks=4)]
        if len(before):
            items.append((crop, mkt, s.iloc[-1], 100 * (s.iloc[-1] / before.iloc[-1] - 1), last))
    d["ticker"], d["last_week"] = items, p.loc[p["price"].notna(), "week"].max()
    return d, []


# ------------------------------------------------------------------ economics (same as Notebook 6)
def net_gain(price_now, log_change, loss, rent, rate):
    keep = (1 - loss) ** MONTHS_STORED
    return (price_now[:, None] * np.exp(log_change) * keep - rent * MONTHS_STORED
            - price_now[:, None] * rate * H / 52 - price_now[:, None])


def with_sell(g):
    return np.column_stack([np.zeros(len(g)), g])


def simulate(e, loss, rent, rate):
    P = e["price_filled"].to_numpy()
    actual = with_sell(net_gain(P, e[[f"target_{h}w" for h in H]].to_numpy(), loss, rent, rate))
    seasonal = with_sell(net_gain(P, e[[f"base_seasonal_{h}w" for h in H]].to_numpy(), loss, rent, rate))
    forecast = with_sell(net_gain(P, e[[f"pred_{h}w_best" for h in H]].to_numpy(), loss, rent, rate))
    pessimistic = with_sell(net_gain(P, e[[f"q10_{h}w" for h in H]].to_numpy(), loss, rent, rate))
    ok = pessimistic >= -0.10 * P[:, None]
    ok[:, 0] = True
    n = len(e)
    choices = {
        "Sell at harvest": np.zeros(n, dtype=int), "Always store 4 weeks": np.full(n, 1),
        "Always store 8 weeks": np.full(n, 2), "Always store 12 weeks": np.full(n, 3),
        "Seasonal rule": seasonal.argmax(1), "Forecast rule": forecast.argmax(1),
        "Risk-aware forecast": np.where(ok, forecast, -np.inf).argmax(1), "Perfect foresight": actual.argmax(1),
    }
    return {r: (c, actual[np.arange(n), c]) for r, c in choices.items()}


def sample_log_change(q10, q50, q90, n, rng, centre=None):
    # piecewise-linear quantile function through the 10th, 50th and 90th percentiles;
    # if centre is given, the distribution is shifted so its median equals the main model's forecast
    q10, q50, q90 = np.sort([q10, q50, q90])
    if centre is not None:
        q10, q90, q50 = q10 - q50 + centre, q90 - q50 + centre, centre
    u = rng.uniform(0.005, 0.995, n)
    return np.where(u < 0.5, q50 - (0.5 - u) / 0.4 * (q50 - q10), q50 + (u - 0.5) / 0.4 * (q90 - q50))


def khata(df, title, kn, money_cols=(), pct_cols=(), highlight=None, note=""):
    # renders a table as a page of a ledger book; positive money in green (jama), negative in red (naam)
    head = "".join(f'<th class="{"num" if c in money_cols or c in pct_cols else ""}">{c}</th>' for c in df.columns)
    body = ""
    for _, r in df.iterrows():
        cells = ""
        for c in df.columns:
            v = r[c]
            if c in money_cols and pd.notna(v):
                cells += f'<td class="num {"jama" if v >= 0 else "naam"}">{inr(v, sign=True)}</td>'
            elif c in pct_cols:
                cells += f'<td class="num">{"-" if pd.isna(v) else f"{100 * v:.0f}%"}</td>'
            else:
                cells += f"<td>{v}</td>"
        body += f'<tr class="{"hl" if highlight is not None and r.iloc[0] == highlight else ""}">{cells}</tr>'
    md(f'<div class="khata"><div class="kt">{title}<span>{kn}</span></div>'
       f'<table><tr>{head}</tr>{body}</table>'
       f'{f"<div class=note>{note}</div>" if note else ""}</div>')


# ------------------------------------------------------------------ farmer forecast (any date, any district)
# The Notebook 5 models need the last 52 weeks of prices in a core market, which a farmer may not have, and they stop
# in April 2026. This smaller model needs only what a farmer knows: district, date and today's price.
# It learns how prices moved 4, 8 and 12 weeks after a week when the price was X% above or below its normal level,
# at that time of year, in that district. Ranges are widened with the years after the crop's train/test cut
# (the same conformal step as Notebook 5), and its accuracy on those years is shown on the page.
FARMER_X = ["dev", "sin", "cos", "dcode"]


def district_table(crop, live_w=None):
    panel = load()[0]["panel"]
    d = (panel[panel["commodity"] == crop].groupby(["week", "district"])["price_filled"]
         .median().unstack().sort_index())
    if live_w is not None and len(live_w):
        lv = live_w.groupby(["week", "old_district"])["price"].median().unstack()
        lv = lv[[c for c in lv.columns if c in d.columns]]
        lv = lv[lv.index > d.index.max()]                 # stored data first, live prices after it
        if len(lv):
            d = pd.concat([d, lv]).sort_index()
            full = pd.date_range(d.index.min(), d.index.max(), freq="W-MON")
            d = d.reindex(full)
            recent = d.index > full[-1] - pd.Timedelta(weeks=len(lv) + 8)
            d.loc[recent] = d.loc[recent].interpolate(limit=4, limit_area="inside")   # short gaps only, as in Notebook 2
    return d


def farmer_frame(d):
    parts = []
    for dist in d.columns:
        s = d[dist]
        ref = s.shift(1).rolling(52, min_periods=26).median()        # normal level: median of the last 52 weeks
        f = pd.DataFrame({"district": dist, "week": s.index, "P": s.values, "dev": np.log(s / ref).values})
        for h in H:
            f[f"t{h}"] = np.log(s.shift(-h) / s).values             # what happened h weeks later
        parts.append(f)
    f = pd.concat(parts).dropna(subset=["P", "dev"])
    woy = f["week"].dt.isocalendar().week.astype(int).clip(1, 52)
    f["woy"] = woy
    f["sin"], f["cos"] = np.sin(2 * np.pi * woy / 52), np.cos(2 * np.pi * woy / 52)
    f["dcode"] = f["district"].map({c: i for i, c in enumerate(d.columns)})
    return f


@st.cache_resource(show_spinner="Training the forecast on the latest prices for this crop (a few seconds)...",
                   max_entries=60)
def farmer_models(crop, live_stamp="", _live_w=None):
    # live_stamp changes when new live prices arrive, so the model is retrained on them
    d = district_table(crop, _live_w)
    f = farmer_frame(d)
    cal_start = load()[0]["cuts"][crop]
    leaf = int(np.clip(len(f) // 40, 20, 200))

    def fit(rows, h, q):
        return HistGradientBoostingRegressor(loss="quantile", quantile=q, max_iter=200, learning_rate=0.03,
                                             max_leaf_nodes=7, min_samples_leaf=leaf, categorical_features=[3],
                                             random_state=0).fit(rows[FARMER_X], rows[f"t{h}"])

    models, adj, check = {}, {}, {}
    for h in H:
        rows = f.dropna(subset=[f"t{h}"])
        early, cal = rows[rows["week"] < cal_start], rows[rows["week"] >= cal_start]
        mid = fit(early, h, 0.5).predict(cal[FARMER_X])
        lo, hi = fit(early, h, 0.1).predict(cal[FARMER_X]), fit(early, h, 0.9).predict(cal[FARMER_X])
        y = cal[f"t{h}"].to_numpy()
        adj[h] = max(0.0, float(np.quantile(np.maximum(lo - y, y - hi), 0.8))) if len(y) else 0.0
        # accuracy on the later years: this model vs the seasonal average (typical change from that week, early years)
        seas = early.groupby(["district", "woy"])[f"t{h}"].median()
        base = pd.Series([seas.get((dd, w), np.nan) for dd, w in zip(cal["district"], cal["woy"])]).fillna(early[f"t{h}"].median())
        check[h] = dict(n=len(y), mae=float(np.mean(np.abs(mid - y))) if len(y) else np.nan,
                        mae_seasonal=float(np.mean(np.abs(base.to_numpy() - y))) if len(y) else np.nan)
        models[h] = {q: fit(rows, h, q) for q in (0.1, 0.5, 0.9)}     # final models use all years
    yearly = np.log(d.median(axis=1)).groupby(d.index.year).median().dropna()   # years with no price are skipped
    growth = float(np.polyfit(yearly.index, yearly.values, 1)[0]) if len(yearly) >= 3 else 0.0   # long-run rise per year (log)
    season = f.groupby(["district", "woy"])["dev"].median()            # usual level at each time of year
    return dict(models=models, adj=adj, d=d, growth=growth, season=season, codes=list(d.columns),
                check=check, cal_start=cal_start)


def farmer_forecast(fm, district, when, price):
    when = pd.Timestamp(when)
    s = fm["d"][district].dropna()
    past = s[s.index <= when]
    if len(past):                                                      # normal level: median of the last 52 reported weeks
        ref = past.iloc[-52:].median()
        gap = max((when - past.index[-1]).days, 0) / 365.25            # years since the district's last reported price
    else:                                                              # date before the district's first price: use its
        ref = s.iloc[:52].median()                                     # first year, carried back with the trend
        gap = (when - s.index[0]).days / 365.25                        # (negative)
    ref *= np.exp(fm["growth"] * gap)                                  # carry the level forward (or back) with the trend
    woy = min(int(when.isocalendar()[1]), 52)
    seas = fm["season"].get((district, woy), 0.0)
    normal = ref * np.exp(0.0 if pd.isna(seas) else seas)
    x = pd.DataFrame([{"dev": np.log(price / ref), "sin": np.sin(2 * np.pi * woy / 52),
                       "cos": np.cos(2 * np.pi * woy / 52), "dcode": fm["codes"].index(district)}])
    fc = {}
    for h in H:
        q = {k: float(m.predict(x)[0]) for k, m in fm["models"][h].items()}
        q10, q50, q90 = np.sort([q[0.1], q[0.5], q[0.9]])
        fc[h] = dict(mid=q50, q10=q10 - fm["adj"][h], q50=q50, q90=q90 + fm["adj"][h])
    return fc, normal, max(gap, 0.0)


# ------------------------------------------------------------------ the decision page (used by two tabs)
def forecast_chart(P, fc, when, crop, params, hist=None, after=None, breakeven=True):
    w = pd.Timestamp(when)
    xs = [w] + [w + pd.Timedelta(weeks=int(x)) for x in H]
    mid_p = [P] + [P * np.exp(fc[x]['mid']) for x in H]
    lo_p = [P] + [P * np.exp(fc[x]['q10']) for x in H]
    hi_p = [P] + [P * np.exp(fc[x]['q90']) for x in H]
    col = crop_color(crop)
    r_, g_, b_ = (int(col[i:i + 2], 16) for i in (1, 3, 5))
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=xs + xs[::-1], y=hi_p + lo_p[::-1], fill="toself", mode="lines", line=dict(width=0),
                             fillcolor=f"rgba({r_},{g_},{b_},.18)", name="Likely range (80%)", hoverinfo="skip"))
    if hist is not None and len(hist):
        fig.add_trace(go.Scatter(x=hist.index, y=hist.values, name="Price so far", line=dict(color=SOIL, width=2.4)))
    fig.add_trace(go.Scatter(x=xs, y=mid_p, name="Forecast", mode="lines+markers",
                             line=dict(color=col, width=3, dash="dash"), marker=dict(size=9, color=col)))
    if breakeven:
        keep = (1 - params["loss"]) ** MONTHS_STORED
        be = [P] + list((P + params["rent"] * MONTHS_STORED + P * params["rate"] * H / 52) / keep)
        fig.add_trace(go.Scatter(x=xs, y=be, name="Break-even price", mode="lines+markers",
                                 line=dict(color="#26408B", width=2.2, dash="dot"), marker=dict(size=7, symbol="x")))
    if after is not None and len(after):
        fig.add_trace(go.Scatter(x=after.index, y=after.values, mode="markers", name="What actually happened",
                                 marker=dict(color="#1F3B2D", size=7, symbol="diamond")))
    fig.update_yaxes(title="Rs per quintal")
    show_chart(style(fig, 440, "Forecast vs break-even" if breakeven else "Where the price may go"))


def rate_card(P, place, when, crop, quintals):
    md(f"""
    <div class="rate">
      <div class="k">నేటి ధర <span>· today's rate</span></div>
      <div class="m">{place} · {crop} ({TELUGU[crop]})</div>
      <div class="p">{inr(P)}<small> / quintal</small></div>
      <span class="chip">{pd.Timestamp(when):%d %b %Y}</span>
      <div class="r">Your lot: <b>{quintals} quintals</b> = <b>{inr(P * quintals)}</b> if sold today</div>
    </div>""")


def perishable_view(P, fc, place, when, crop, quintals, hist=None, after=None):
    # perishable crops cannot be held for weeks, so there is no store option: show where the price may go
    a, b = st.columns([1, 1.35])
    with a:
        rate_card(P, place, when, crop, quintals)
        rows = "".join(f'<div class="ln"><span>In {h} weeks</span><span class="d"></span>'
                       f'<b>{inr(P * np.exp(fc[h]["mid"]))}/q</b></div>'
                       f'<div class="ln"><span>&nbsp; likely range</span><span class="d"></span>'
                       f'<b>{inr(P * np.exp(fc[h]["q10"]))} - {inr(P * np.exp(fc[h]["q90"]))}</b></div>' for h in H)
        md(f"""<div class="patti" style="margin-top:16px">
              <div class="hd"><div class="kn">ధర అంచనా</div><div class="t">PRICE OUTLOOK</div>
                <div class="s">{place.upper()} · {crop.upper()}</div></div>{rows}
              <div class="caution">{crop} keeps for days, not weeks, so storing is not an option. Use the outlook to
              plan the next picking and which mandi to send it to.</div></div>""")
    with b:
        forecast_chart(P, fc, when, crop, None, hist, after, breakeven=False)
    return dict(recommendation="Perishable: price outlook only", expected_gain_rs=None,
                forecast=forecast_summary(P, fc))


def decision_view(P, fc, place, when, crop, quintals, params, hist=None, after=None):
    # fc = {h: {'mid','q10','q50','q90'}} forecast log price changes for 4, 8 and 12 weeks
    if crop in PERISHABLE:
        return perishable_view(P, fc, place, when, crop, quintals, hist, after)
    sell_value = P * quintals
    # expected gain of each option, and 5,000 possible futures to get the odds
    point = with_sell(net_gain(np.array([P]), np.array([[fc[h]['mid'] for h in H]]), **params))[0]
    rng = np.random.default_rng(42)
    chance = [np.nan]
    for k, h in enumerate(H):
        x = sample_log_change(fc[h]['q10'], fc[h]['q50'], fc[h]['q90'], 5000, rng,
                              centre=fc[h]['mid'])
        g = net_gain(np.array([P]), np.tile(x[:, None], (1, 3)), **params)[:, k]
        chance.append(np.mean(g > 0))
    options = ["Sell now"] + [f"Store {h} weeks" for h in H]
    best = int(np.argmax(point))
    top_store = 1 + int(np.argmax(point[1:]))     # best storage option, even if selling wins

    # rate card + balance scale
    c1, c2 = st.columns([1, 1.25])
    with c1:
        rate_card(P, place, when, crop, quintals)
    with c2:
        lean = "store" if best > 0 else "sell"
        frame(f"""<div class="scale-wrap">{tarazu_svg(sell_value, sell_value + point[top_store] * quintals, options[top_store], crop)}
              <div class="verdict" style="color:{'#1F7A3A' if lean == 'store' else BRICK}">
              {'The scale tips towards storing' if lean == 'store' else 'The scale tips towards selling now'}</div></div>""", 290)

    # three sacks
    plank("Three ways to store", "నిల్వ", "forecast price change and what is left in the sack")
    cards = ""
    for k, h in enumerate(H):
        mid = 100 * np.expm1(fc[h]['mid'])
        lo, hi = 100 * np.expm1(fc[h]['q10']), 100 * np.expm1(fc[h]['q90'])
        keep = (1 - params["loss"]) ** MONTHS_STORED[k]
        gain = point[k + 1] * quintals
        wins = int(round(10 * chance[k + 1]))
        icons = "".join(crop_icon(crop, 22, faded=i >= wins) for i in range(10))
        is_best = best == k + 1
        cards += f"""
        <div class="sack-card {'best' if is_best else ''}">
          {'<div class="tag">BEST BET</div>' if is_best else ''}
          {sack_svg(str(h), keep, crop_color(crop))}
          <div class="big {'pos' if mid >= 0 else 'neg'}">{mid:+.0f}%</div>
          <div class="rng">likely {lo:+.0f}% to {hi:+.0f}%</div>
          <div class="money">vs selling now: <b class="{'pos' if gain >= 0 else 'neg'}">{inr(gain, sign=True)}</b></div>
          <div class="odds">wins in <b>{wins} of 10</b> futures</div>
          <div class="icons">{icons}</div>
        </div>"""
    frame(f'<div class="sacks" style="padding-top:14px">{cards}</div>', 400)

    # receipt with the verdict + forecast chart
    a, b = st.columns([1, 1.35])
    with a:
        h = H[top_store - 1]
        m = MONTHS_STORED[top_store - 1]
        fut_rate = P * np.exp(fc[h]['mid'])
        left_q = quintals * (1 - params["loss"]) ** m
        costs = params["rent"] * m * quintals + P * params["rate"] * h / 52 * quintals
        net = fut_rate * left_q - costs
        stamp = ('<div class="stamp sell">SELL NOW<small>ఇప్పుడే అమ్మండి</small></div>' if best == 0 else
                 f'<div class="stamp go">STORE {H[best - 1]} WEEKS<small>నిల్వ చేయండి</small></div>')
        md(f"""
        <div class="patti">
          <div class="hd"><div class="kn">అమ్మకపు పట్టీ</div><div class="t">PATTI</div>
            <div class="s">{place.upper()} · {when:%d-%m-%Y} · {crop.upper()} {quintals} Q</div></div>
          <div class="ln tot"><span>A. Sell now</span><span class="d"></span><b>{inr(sell_value)}</b></div>
          <div class="sec">B. Store {h} weeks</div>
          <div class="ln"><span>Expected rate</span><span class="d"></span><b>{inr(fut_rate)}/q</b></div>
          <div class="ln neg"><span>Crop left after loss</span><span class="d"></span><b>{left_q:,.1f} q</b></div>
          <div class="ln neg"><span>Rent + interest</span><span class="d"></span><b>{inr(-costs)}</b></div>
          <div class="ln tot"><span>B. Expected net</span><span class="d"></span><b>{inr(net)}</b></div>
          <div class="ln tot {'neg' if net < sell_value else ''}"><span>B minus A</span><span class="d"></span><b>{inr(net - sell_value, sign=True)}</b></div>
          <div class="foot"><span></span>{stamp}</div>
        </div>""")
    with b:
        forecast_chart(P, fc, when, crop, params, hist, after, breakeven=True)
        md(f'<p style="font-size:.9rem;color:{MUTED};margin-top:-8px">Storing pays only when the forecast is above '
           f'the break-even line.</p>')
    return dict(recommendation=options[best], expected_gain_rs=round(float(point[best] * quintals), 2),
                forecast=forecast_summary(P, fc))


def forecast_summary(P, fc):
    # what gets stored with a saved decision: expected price and 80% range for each horizon
    return {f"{h}w": {"price": round(float(P * np.exp(fc[h]["mid"])), 1),
                      "low": round(float(P * np.exp(fc[h]["q10"])), 1),
                      "high": round(float(P * np.exp(fc[h]["q90"])), 1)} for h in H}


# ------------------------------------------------------------------ page
md(f"<style>{CSS}</style>")
data, missing = load()

md(f"""
<div class="board"><div class="board-in">
  <div>{chilli_svg(92)}</div>
  <div class="board-txt">
    <div class="board-top">వ్యవసాయ మార్కెట్ &nbsp;·&nbsp; <b>ANDHRA PRADESH MANDI DESK</b></div>
    <div class="board-title">Sell Now <span>or</span> Store?</div>
    <div class="board-kn">ఇప్పుడు అమ్మాలా, నిల్వ చేయాలా?</div>
    <p class="board-sub">25 crops from Andhra Pradesh's mandis &nbsp;·&nbsp; forecasts for 4, 8 and 12 weeks</p>
  </div>
  <div>{onion_svg(92)}</div>
</div></div>
""")

if data is None:
    st.error(f"Missing files in {DATA}: {', '.join(missing)}. Run Notebooks 2-6 first.")
    st.stop()

pred, panel, mm = data["pred"], data["panel"], data["mm"]

# ------------------------------------------------------------------ live prices (Agmarknet, fetched by Supabase twice a day)
MARKET_DISTRICT = {live.norm(m): d for m, d in panel.groupby("market")["district"].first().items()}
live_wk, live_dy, live_err = live.load_live(MARKET_DISTRICT, str(panel["week"].max().date()),
                                            str((live._config() or ("",))[0]))
LIVE_ON = not live_wk.empty or not live_dy.empty


def live_for(crop):
    """Cleaned live weekly prices of one crop, and a stamp that changes when new prices arrive."""
    w = live.clean_against(live_wk, panel, crop) if not live_wk.empty else live_wk
    return w, (str(w["last_day"].max().date()) if len(w) else "")


def latest_live(crop, district=None, market=None, days=14):
    """Latest live modal price for a crop (optionally in one old district or market): (price, date, market) or None."""
    if live_dy.empty:
        return None
    x = live_dy[live_dy["crop"] == crop]
    w, _ = live_for(crop)
    if len(w):
        lo, hi = w["price"].min() * 0.7, w["price"].max() * 1.4
        x = x[(x["modal_price"] >= lo) & (x["modal_price"] <= hi)]
    if district is not None:
        x = x[x["old_district"] == district]
    if market is not None:
        x = x[x["market_key"] == live.norm(market)]
    x = x[x["arrival_date"] >= pd.Timestamp.today().normalize() - pd.Timedelta(days=days)]
    if x.empty:
        return None
    day = x["arrival_date"].max()
    x = x[x["arrival_date"] == day]
    top = x["market"].value_counts().index[0]
    return float(x["modal_price"].median()), day, top


# LED price board (Mandi dhara): latest live price of each crop in its busiest mandi, else the last stored price
run, n_live = "", 0
for c, mkt, now, ch, wk in data["ticker"]:
    lv = latest_live(c, days=21)
    if lv is not None:
        w, _ = live_for(c)
        price_now, day, mk = lv
        x = live_dy[(live_dy["crop"] == c) & (live_dy["arrival_date"] == day)]
        before = w[(w["market_key"] == live.norm(mk)) & (w["week"] <= day - pd.Timedelta(weeks=4))]
        ch = 100 * (price_now / before.sort_values("week")["price"].iloc[-1] - 1) if len(before) else 0.0
        mkt, now, label = re.sub(r"\s+APMC$", "", mk), price_now, f"{day:%d %b}"
        n_live += 1
    else:
        label = f"{wk:%b %Y}"
    cls, arrow = ("up", "▲") if ch >= 0 else ("dn", "▼")
    run += f'<span>{c.upper()} · {mkt.upper()} {inr(now)} <b class="{cls}">{arrow} {abs(ch):.1f}%</b> <small>({label})</small></span>'
md(f'<div class="led"><div class="led-tag">{"MANDI DHARA · LIVE" if n_live else "MANDI DHARA"}</div>'
   f'<div class="led-run" style="padding-left:260px">{run}{run}</div></div>')

# ------------------------------------------------------------------ the 4 inputs (on the page, so phones see them)
def crop_inputs():
    prof = st.session_state.get("sb_profile") or {}
    fav = [c for c in (prof.get("main_crops") or []) if c in CROPS]
    with st.container(key="inputs"):
        md('<div class="chalk-h">Your crop <small>మీ పంట</small></div>')
        c1, c2, c3, c4 = st.columns([1.3, 1.3, 0.8, 1.4])
        with c1:
            crop = st.selectbox("Crop", CROPS, index=CROPS.index(fav[0] if fav else "Dry Chillies"),
                                format_func=lambda c: f"{EMOJI[CROP_GROUP[c]]} {c} · {TELUGU[c]}")
        markets = pred[pred["commodity"] == crop]["market"].value_counts().index.tolist()
        with c2:
            market = st.selectbox("Your mandi", sorted(markets), index=sorted(markets).index(markets[0]))
        with c3:
            quintals = st.number_input("Quantity (quintals)", min_value=1, max_value=10000, value=50, step=5)
        with c4:
            if crop in PERISHABLE:
                params, preset = dict(loss=0.0, rent=0.0, rate=0.0), "Perishable"
                md(f'<div class="chalk-note" style="margin-top:6px">{crop} is <b>perishable</b>: it keeps for days, '
                   f'not weeks, so the desk shows where the price may go instead of a store-or-sell verdict.</div>')
            else:
                options = storage_options(crop)
                preset = st.selectbox("Storage type", [o for o in options if not o.startswith("No costs")])
                p = options[preset]
                params = dict(loss=p["loss"] / 100, rent=p["rent"], rate=p["rate"] / 100)
                md(f'<div class="chalk-note">Loses <b>{p["loss"]:g}%</b> of the crop a month, costs '
                   f'<b>Rs {p["rent"]:g}</b>/quintal a month, plus <b>{p["rate"]:g}%</b> interest a year.</div>')
    return crop, market, quintals, params, preset


def mandi_desk():
    crop, market, quintals, params, preset = crop_inputs()
    tab_farmer, tab_decide, tab_prices, tab_backtest = st.tabs(
        ["🧑‍🌾  My crop today", "⚖️  Past weeks", "📈  Prices", "📒  Khata: back-test"])

    # ------------------------------------------------------------------ tab 0: farmer enters today's details
    with tab_farmer:
        live_w, stamp = live_for(crop)
        fm = farmer_models(crop, stamp, live_w)
        md('<p>Tell the mandi desk about your crop. The forecast says where the price may be in 4, 8 and 12 weeks'
           + (' and whether storing beats selling today, with the storage type you chose above.</p>' if crop not in PERISHABLE else '.</p>'))
        dists = fm["codes"]
        home = panel.loc[(panel["commodity"] == crop) & (panel["market"] == market), "district"]
        c1, c2, c3 = st.columns(3)
        with c1:
            district = st.selectbox("Your district", dists,
                                    index=dists.index(home.iloc[0]) if len(home) and home.iloc[0] in dists else 0)
        first_seen = fm["d"][district].dropna().index[0]
        with c2:
            when = st.date_input("Date", value=pd.Timestamp.today().date(), min_value=first_seen.date(),
                                 max_value=pd.Timestamp("2027-12-31").date(),
                                 help=f"Prices from {district} start in {first_seen:%B %Y}.")
        _, normal, gap = farmer_forecast(fm, district, when, 1000.0)
        lv = latest_live(crop, district=district) if abs((pd.Timestamp(when) - pd.Timestamp.today().normalize()).days) <= 3 else None
        start_price = int(round(lv[0], -1)) if lv else int(round(normal, -1))
        with c3:
            price = st.number_input("Today's mandi price (Rs per quintal)", min_value=100, max_value=100000,
                                    value=min(max(start_price, 100), 100000), step=50,
                                    key=f"price-{crop}-{district}-{when}-{lv[1]:%Y%m%d}" if lv else f"price-{crop}-{district}-{when}",
                                    help="Filled in with the latest Agmarknet price from your district when there is one. "
                                         "Change it to the price you were offered.")
        if lv:
            md(f'<p style="font-size:.9rem;margin:-6px 0 6px">🟢 <b>Live:</b> latest Agmarknet price in {district} is '
               f'<b>{inr(lv[0])}</b>/q ({re.sub(r"\s+APMC$", "", lv[2])}, {lv[1]:%d %b %Y}). Prices update twice a day.</p>')
        elif LIVE_ON and abs((pd.Timestamp(when) - pd.Timestamp.today().normalize()).days) <= 3:
            md(f'<p style="font-size:.9rem;margin:-6px 0 6px;color:{MUTED}">No {crop.lower()} price from {district} in the '
               f'last 2 weeks on Agmarknet, so the box starts at the usual price. Type the price you were offered.</p>')
        fc, normal, gap = farmer_forecast(fm, district, when, float(price))
        diff = 100 * (price / normal - 1)
        last_seen = fm["d"][district].dropna().index[-1]
        md(f'<div class="chalk-note" style="background:{BOARD};padding:10px 16px;border-radius:8px;border:6px solid #7A4E2D;'
           f'font-size:1.02rem">A normal {crop.lower()} price in {district} at this time of year is about '
           f'<b style="color:#F7D046">{inr(normal)}</b>. '
           + ("Your price is about normal." if abs(diff) < 1 else
              f'Your price is <b style="color:#F7D046">{abs(diff):.0f}% {"above" if diff > 0 else "below"}</b> normal.')
           + (f' (The last {crop.lower()} price reported from {district} is from {last_seen:%B %Y}, so the normal level is '
              f'carried forward {gap:.1f} years with the long-run price trend; treat it as a rough guide.)' if gap > 0.1 else '')
           + '</div>')
        dser = fm["d"][district].dropna()
        w = pd.Timestamp(when)
        summary = decision_view(float(price), fc, f"{district} district", w, crop, quintals, params,
                                hist=dser.loc[w - pd.Timedelta(weeks=30):w] if w <= dser.index[-1] + pd.Timedelta(weeks=1) else None,
                                after=dser.loc[w + pd.Timedelta(days=1):w + pd.Timedelta(weeks=12)])
        if db.enabled() and db.user():
            acct.save_decision_box(crop, district, when, price, quintals, preset, summary)
        ck = fm["check"][12]
        if ck["n"] >= 20:
            better = ck["mae"] < ck["mae_seasonal"]
            note = (f'Tested on {ck["n"]:,} district-weeks from {fm["cal_start"]:%b %Y} onwards (years it did not learn from), its '
                    f'12-week error was {ck["mae"]:.2f} against {ck["mae_seasonal"]:.2f} for the seasonal average '
                    f'({"better" if better else "not better"} than the season alone).')
        else:
            note = 'There were too few recent prices to test this forecast on later years, so treat it as a rough guide.'
        md(f'<p style="font-size:.88rem;color:{MUTED}">How this forecast works: a model trained on Andhra Pradesh mandi prices '
           f'learns how prices moved after weeks when they were above or below normal, at each time of year, in each district. '
           f'{note} A forecast gives odds, not certainty.</p>')

    # ------------------------------------------------------------------ tab 1: decision helper on real past weeks
    with tab_decide:
        rows = pred[(pred["commodity"] == crop) & (pred["market"] == market)].sort_values("week")
        rows = rows.dropna(subset=["price_filled", "pred_12w_best", "q10_12w"])
        if rows.empty:
            st.warning("No forecasts for this market.")
        else:
            weeks = rows["week"].dt.date.tolist()
            week = st.select_slider(f"Decision week (test period, {weeks[0]:%b %Y} to {weeks[-1]:%b %Y})",
                                    options=weeks, value=weeks[-1])
            row = rows[rows["week"].dt.date == week].iloc[0]
            pm = panel[(panel["commodity"] == crop) & (panel["market"] == market)].set_index("week").sort_index()
            w = row["week"]
            fc = {h: dict(mid=row[f"pred_{h}w_best"], q10=row[f"q10_{h}w"], q50=row[f"q50_{h}w"], q90=row[f"q90_{h}w"]) for h in H}
            decision_view(row["price_filled"], fc, f"{market} market yard", w, crop, quintals, params,
                          hist=pm.loc[w - pd.Timedelta(weeks=30):w, "price_filled"],
                          after=pm.loc[w + pd.Timedelta(days=1):w + pd.Timedelta(weeks=12), "price"].dropna())

    # ------------------------------------------------------------------ tab 2: prices
    with tab_prices:
        pmk = panel[(panel["commodity"] == crop) & (panel["market"] == market)].sort_values("week")
        plank(f"{crop} price at {market}", f"{TELUGU[crop]} ధర", "weekly modal price")
        fig = go.Figure()
        fig.add_trace(go.Scatter(x=pmk["week"], y=pmk["state_median"], name="Andhra Pradesh median", line=dict(color=MUTED, width=1)))
        fig.add_trace(go.Scatter(x=pmk["week"], y=pmk["price_filled"], name=market, line=dict(color=crop_color(crop), width=1.8)))
        lw, _ = live_for(crop)
        if len(lw):
            lm = lw[lw["market_key"] == live.norm(market)].groupby("week")["price"].median()
            ls = lw.groupby("week")["price"].median()
            if len(lm):
                fig.add_trace(go.Scatter(x=lm.index, y=lm.values, name=f"{market} · live", mode="lines+markers",
                                         line=dict(color=crop_color(crop), width=2.2, dash="dot"), marker=dict(size=5)))
            fig.add_trace(go.Scatter(x=ls.index, y=ls.values, name="Andhra Pradesh median · live",
                                     line=dict(color=MUTED, width=1, dash="dot")))
        fig.update_yaxes(title="Rs per quintal")
        show_chart(style(fig, 400))

        plank("Crop calendar", "పంట క్యాలెండర్", "price in each month vs the yearly average: green = cheap (harvest)")
        s = mm[(mm["commodity"] == crop) & mm["full_year"] & (mm["year"] <= 2025)]
        vals = (s[s["market"] == market].groupby("month")["seasonal_rel"].median().reindex(range(1, 13))
                .fillna(s.groupby("month")["seasonal_rel"].median()) * 100)
        colors = [LEAF if v < 100 else crop_color(crop) for v in vals]
        fig = go.Figure(go.Barpolar(r=vals, theta=MONTH_NAMES, marker_color=colors, marker_line_color="#FFFBEF",
                                    marker_line_width=2, hovertemplate="%{theta}: %{r:.0f}% of yearly average<extra></extra>"))
        fig.update_layout(polar=dict(hole=0.3, bgcolor="rgba(255,251,239,.85)",
                                     radialaxis=dict(range=[vals.min() - 8, vals.max() + 4], ticksuffix="%", tickfont=dict(size=10)),
                                     angularaxis=dict(direction="clockwise", rotation=90)), showlegend=False)
        show_chart(style(fig, 440))

    # ------------------------------------------------------------------ tab 3: back-test as a khata
    with tab_backtest:
        if crop in PERISHABLE:
            st.info(f"{crop} is perishable, so there is no storage back-test. Pick a storable crop (grains, pulses, oilseeds, "
                    f"cotton, spices, jaggery, onion or potato) to see how the forecast rule did against storing by habit.")
        else:
            months = data["harvest"][crop]
            md(f'<p>Every harvest-time decision ({", ".join(MONTH_NAMES[m - 1] for m in months)}) in the test period '
               f'(from {data["cuts"][crop]:%b %Y}), replayed with your storage type. Gain over selling at harvest, in Rs per '
               f'quintal: <span style="color:#1F7A3A;font-weight:700">green = profit</span>, '
               f'<span style="color:{BRICK};font-weight:700">red = loss</span>.</p>')
            e = pred[(pred["commodity"] == crop) & pred["week"].dt.month.isin(months) & pred["price"].notna()]
            e = e.dropna(subset=[f"target_{h}w" for h in H] + [f"pred_{h}w_best" for h in H] + [f"q10_{h}w" for h in H]
                         + [f"base_seasonal_{h}w" for h in H])
            if len(e) < 5:
                st.warning("Too few harvest-time decisions to replay for this crop.")
            else:
                res = simulate(e, **params)
                summ = pd.DataFrame([{"Rule": r, "Mean gain (Rs/q)": g.mean(), "Worse than selling": (g < 0).mean(),
                                      "Stored in": (c > 0).mean()} for r, (c, g) in res.items()])
                fr = summ.set_index("Rule").loc["Forecast rule", "Mean gain (Rs/q)"]
                khata(summ, f"{crop} khata · {len(e):,} decisions in {e['market'].nunique()} markets", "లెక్కల పుస్తకం",
                      money_cols=["Mean gain (Rs/q)"], pct_cols=["Worse than selling", "Stored in"], highlight="Forecast rule",
                      note=f"For your {quintals} quintals, the forecast rule averages {inr(fr * quintals, sign=True)} "
                           f"per decision compared with selling at harvest.")


# ------------------------------------------------------------------ login, menu and pages
if db.enabled():
    if db.user() is None:
        acct.handle_email_link()
    if db.user() is None:
        acct.try_restore()
    if db.user() is None:
        acct.hash_to_query()
        acct.login_page()
        acct.cookie_sync()
        st.stop()
    with st.sidebar:
        acct.account_sidebar()
    if st.session_state.pop("_welcome", False):
        st.toast("Welcome! Your account is ready. Fill in your profile so the desk opens on your crop.", icon="🌾")
    if st.session_state.get("_must_set_password"):
        acct.set_password_page()
        acct.cookie_sync()
        st.stop()
    PAGES = ["🌾 Mandi desk", "📒 My records", "📣 Report a price", "👤 Profile"] + (["🛡️ Admin"] if db.is_admin() else [])
    page = st.segmented_control("Menu", PAGES, default=PAGES[0], key="nav", label_visibility="collapsed") or PAGES[0]
else:
    page = "🌾 Mandi desk"

with st.sidebar:
    md('<div class="chalk-note" style="margin-top:18px;opacity:.85">FDS project · Amrita, Bengaluru<br>'
       'Janani Sree M · Shreyash Shanmukh Piriya</div>')

if page == "🌾 Mandi desk":
    mandi_desk()
elif page == "📒 My records":
    acct.records_page()
elif page == "📣 Report a price":
    fav = [c for c in ((st.session_state.get("sb_profile") or {}).get("main_crops") or []) if c in CROPS]
    acct.report_page(CROPS, TELUGU, panel, fav[0] if fav else "Paddy")
elif page == "👤 Profile":
    acct.profile_page(CROPS, TELUGU)
elif page == "🛡️ Admin" and db.is_admin():
    acct.admin_page(panel)

if db.enabled():
    acct.cookie_sync()
