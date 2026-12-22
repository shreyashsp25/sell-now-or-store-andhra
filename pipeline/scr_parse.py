"""Andhra Pradesh "Season and Crop Report" (Directorate of Economics & Statistics, des.ap.gov.in) -> district yield and
production observations (Prompt 3: recent district production, 2016- , replacing nothing; APY stays as 1997-2015 history).

Tables parsed: "Detailed table V A: Yield per hectare of principal crops ... by districts" (kg/ha) and "V B: Total out-turn
of principal crops ... by districts" (tonnes). Columns are mapped by position: the printed column numbers give each column's
x position; the season label above it (Kharif / Rabi / Total / 'preceeding 5 years' average) and the crop name above the
column group decide what it is. Rows are the district rows in the report's order plus the Andhra Pradesh total; a page is
used only if it has exactly districts + 1 numeric rows. Blank cells stay missing (never 0).

  python3 pipeline/scr_parse.py SEASONANDCROPREPORT_2024_25.pdf 2024 --out scr_2024.json
Also "IV A/B: Area under food / non-food crops ... by districts" (hectares), used to check yields: a printed yield is valid
only if it equals production x 1000 / area of the same crop, season and place (state yield is never a sum of yields).
Output rows: [source_id, indicator, commodity, geo, period, obs_date, value, unit, value_orig, unit_orig, status, check, page]
check: ok | sum_mismatch(...) | no_state_total | duplicate_conflict | yield_mismatch(...) | yield_no_matching_production_or_area
       | yield_avg_not_checkable | yield_with_zero_area
"""
import argparse, json, re, sys
from collections import defaultdict
import pdfplumber
from pathlib import Path
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from produce import COMMODITY_TO_CROP, PRODUCE, key as ckey  # noqa: E402
APP = {n.lower(): n for n in PRODUCE}

DISTRICTS = [  # report order (2022-2025 reports) -> LGD code of the current district
    ("Srikakulam", "519"), ("Vizianagaram", "521"), ("Parvathipuram Manyam", "743"), ("Alluri Sitharama Raju", "745"),
    ("Visakhapatnam", "520"), ("Anakapalli", "744"), ("Kakinada", "746"), ("Dr. B.R. Ambedkar Konaseema", "747"),
    ("East Godavari", "505"), ("West Godavari", "523"), ("Eluru", "748"), ("Krishna", "510"), ("NTR", "749"), ("Guntur", "506"),
    ("Bapatla", "750"), ("Palnadu", "751"), ("Prakasam", "517"), ("Sri Potti Sriramulu Nellore", "515"), ("Kurnool", "511"),
    ("Nandyal", "755"), ("Ananthapuramu", "502"), ("Sri Sathya Sai", "754"), ("YSR Kadapa", "504"), ("Annamayya", "753"),
    ("Chittoor", "503"), ("Tirupati", "752")]
OLD13 = [("Srikakulam", "D:Srikakulam"), ("Vizianagaram", "D:Vijayanagaram"), ("Visakhapatnam", "D:Visakhapatnam"),
         ("East Godavari", "D:East Godavari"), ("West Godavari", "D:West Godavari"), ("Krishna", "D:Krishna"), ("Guntur", "D:Guntur"),
         ("Prakasam", "D:Prakasam"), ("S.P.S.Nellore", "D:Nellore"), ("Chittoor", "D:Chittor"), ("YSR Kadapa", "D:Cuddapah"),
         ("Ananthapuramu", "D:Anantapur"), ("Kurnool", "D:Kurnool")]   # reports up to 2021-22 (13 districts, this order)
SKIP_CROPS = {"total", "(except coconut )", "(except coconut)"}
CROP_MAP = {  # report crop name -> app crop (None: kept under the report name, no app crop)
    "paddy": "Paddy", "rice": "Rice", "wheat": "Wheat", "jowar": "Jowar", "bajra": "Bajra", "maize": "Maize", "ragi": "Ragi",
    "korra": "Foxtail Millet", "redgram": "Red Gram", "red gram": "Red Gram", "greengram": "Green Gram", "green gram": "Green Gram",
    "blackgram": "Black Gram", "black gram": "Black Gram", "bengalgram": "Bengal Gram", "bengal gram": "Bengal Gram",
    "horsegram": "Horse Gram", "horse gram": "Horse Gram", "groundnut": "Groundnut", "ground nut": "Groundnut", "sesamum": "Sesame",
    "gingelly": "Sesame", "sunflower": "Sunflower", "castor": "Castor Seed", "soyabean": "Soyabean", "soybean": "Soyabean",
    "cotton": "Cotton", "chillies": "Dry Chillies", "chillies dry": "Dry Chillies", "chilli": "Dry Chillies", "turmeric": "Turmeric",
    "sugarcane": "Sugarcane", "sugarcane cane": "Sugarcane", "sugarcane gur": "Jaggery", "cotton kapas": "Cotton", "cotton lint": "Cotton Lint", "tobacco": "Tobacco", "onion": "Onion", "coriander": "Coriander Seed", "mesta": "Mesta", "safflower": "Safflower",
    "sesamum (gingelly)": "Sesame", "sesamum (gingely)": "Sesame", "coconut(in": "Coconut", "custard": "Custard Apple",
    "rape and": "Mustard", "cowgram": "Cowpea", "ajwain": "Ajwain", "rajma beans": "Rajma", "chillies (dried)": "Dry Chillies", "tamarind": "Tamarind", "ginger": "Ginger",
    "black pepper": "Black Pepper", "mestha": "Mesta", "banana": "Banana", "mango": "Mango", "cashewnut": "Cashew", "cashewnuts": "Cashew", "cashew": "Cashew",
    "green chillies": "Green Chilli", "bhendi": "Bhindi", "plantains": "Banana", "acidlime": "Lemon", "lime": "Lime", "sweet orange": "Sweet Lime",
    "areca nuts": "Arecanut", "arecanuts": "Arecanut", "ajwan": "Ajwain", "soyabeen": "Soyabean", "nigerseed": "Niger Seed", "niger seed": "Niger Seed"}
SEASONS = ("kharif", "rabi", "total")


def words_lines(page):
    ws = page.extract_words(keep_blank_chars=False, use_text_flow=False)
    return ws


NEW_ONLY = {"parvathipuram": "743", "alluri": "745", "anakapalli": "744", "anakapalle": "744", "kakinada": "746", "konaseema": "747",
            "drbrambedkar": "747", "ambedkar": "747", "eluru": "748", "ntr": "749", "bapatla": "750", "palnadu": "751", "nandyal": "755",
            "srisathya": "754", "sathyasai": "754", "annamayya": "753", "tirupati": "752"}
SHARED = {"srikakulam": ("519", "Srikakulam"), "vizianagaram": ("521", "Vijayanagaram"), "vizianagram": ("521", "Vijayanagaram"),
          "visakhapatnam": ("520", "Visakhapatnam"), "visakahapatnam": ("520", "Visakhapatnam"), "vishakhapatnam": ("520", "Visakhapatnam"),
          "vishakapatnam": ("520", "Visakhapatnam"), "visakapatnam": ("520", "Visakhapatnam"), "prakasham": ("517", "Prakasam"),
          "vijayanagaram": ("521", "Vijayanagaram"), "chitoor": ("503", "Chittor"), "anantapuramu": ("502", "Anantapur"), "eastgodavari": ("505", "East Godavari"), "westgodavari": ("523", "West Godavari"),
          "krishna": ("510", "Krishna"), "guntur": ("506", "Guntur"), "prakasam": ("517", "Prakasam"), "nellore": ("515", "Nellore"),
          "spsnellore": ("515", "Nellore"), "sripottisriramulunellore": ("515", "Nellore"), "sripottisriramulu": ("515", "Nellore"),
          "kurnool": ("511", "Kurnool"), "ananthapuramu": ("502", "Anantapur"), "anantapur": ("502", "Anantapur"), "ananthapur": ("502", "Anantapur"),
          "ysrkadapa": ("504", "Cuddapah"), "kadapa": ("504", "Cuddapah"), "cuddapah": ("504", "Cuddapah"), "ysr": ("504", "Cuddapah"),
          "chittoor": ("503", "Chittor")}
TELANGANA = {"mahabubnagar": "Mahabubnagar", "mahaboobnagar": "Mahabubnagar", "mahbubnagar": "Mahabubnagar", "rangareddy": "Ranga Reddy", "hyderabad": "Hyderabad",
             "medak": "Medak", "nizamabad": "Nizamabad", "adilabad": "Adilabad", "karimnagar": "Karimnagar", "warangal": "Warangal",
             "khammam": "Khammam", "nalgonda": "Nalgonda"}
REGION = ("coastal", "rayalaseema", "telangana", "northcoastal", "southcoastal", "circars")


def by_name(rnames, rows):
    """Rows identified by the district name printed on them (any district structure, any order). Returns (geos, rows)
    or None when the names cannot all be read. 26-district reports -> N:<LGD>; 13-district -> D:<district as it was>;
    undivided reports (with Telangana districts) -> TG:<district> and the state row as AP_UNITED (never called AP).
    Regional subtotal rows are left out."""
    keys = []
    for nm in rnames:
        k = re.sub(r"[^a-z]", "", nm.lower())
        if not k:
            return None
        if any(k.startswith(r) for r in REGION) and not k.startswith("telanganastate"):
            keys.append(("region", None)); continue
        if "total" in k or k.startswith("andhra") or k.startswith("state") or k.startswith("ap"):
            keys.append(("state", None)); continue
        hit = next((("new", v) for kk, v in NEW_ONLY.items() if k.startswith(kk)), None) or \
              next((("shared", v) for kk, v in SHARED.items() if k.startswith(kk)), None) or \
              next((("tg", v) for kk, v in TELANGANA.items() if k.startswith(kk)), None)
        if not hit:
            return None
        keys.append(hit)
    if sum(1 for t, _ in keys if t == "state") != 1 or keys[-1][0] != "state":
        return None
    new = any(t == "new" for t, _ in keys); united = any(t == "tg" for t, _ in keys)
    geos, out = [], []
    for (t, v), r in zip(keys, rows):
        if t == "region":
            continue
        if t == "state":
            geos.append("AP_UNITED" if united else "AP")
        elif t == "new":
            geos.append("N:" + v)
        elif t == "shared":
            geos.append("N:" + v[0] if new else "D:" + v[1])
        else:
            geos.append("TG:" + v)
        out.append(r)
    if len(set(geos)) != len(geos) or len(geos) < 10:
        return None
    return geos, out


def ocr_words(pdf_path, page_no, dpi=300):
    """Words of one page by OCR (reports whose PDF text has no digits: 2013-14, 2016-17). Table rules are removed
    before tesseract; boxes are scaled to PDF points so the normal table logic and all checks apply unchanged."""
    import subprocess, tempfile
    import cv2
    import numpy as np
    import pytesseract
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(["pdftoppm", "-r", str(dpi), "-f", str(page_no), "-l", str(page_no), "-png", pdf_path, f"{t}/p"], check=True)
        img = cv2.imread(next(Path(t).glob("p*.png")).as_posix(), cv2.IMREAD_GRAYSCALE)
    bw = cv2.threshold(img, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
    lines = cv2.morphologyEx(bw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (60, 1))) | \
        cv2.morphologyEx(bw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, 60)))
    clean = 255 - cv2.subtract(bw, cv2.dilate(lines, np.ones((3, 3), np.uint8)))
    d = pytesseract.image_to_data(clean, config="--psm 6", output_type=pytesseract.Output.DICT)
    k = 72 / dpi
    return [{"text": d["text"][i], "x0": d["left"][i] * k, "x1": (d["left"][i] + d["width"][i]) * k, "top": d["top"][i] * k}
            for i in range(len(d["text"])) if d["text"][i].strip() and float(d["conf"][i]) > 30]


def parse_page(page, ndist, names=None):
    """Some reports print two tables on one page: each part from one "Detailed table" title to the next is parsed alone."""
    ws = page if isinstance(page, list) else words_lines(page)
    titles = sorted({round(w["top"]) for i, w in enumerate(ws) if w["text"].lower() == "detailed" and i + 1 < len(ws)
                     and ws[i + 1]["text"].lower().startswith("table")})
    if len(titles) < 2:
        return parse_words(ws, ndist, names)
    out = []
    bounds = [-1] + titles[1:] + [10 ** 6]
    for a, b in zip(bounds[:-1], bounds[1:]):
        part = [w for w in ws if a - 2 <= w["top"] < b - 2]
        r = parse_words(part, ndist, names)
        out += [x for x in r if x[0] != "skip"] if any(x[0] != "skip" for x in r) or out else r
    return out


def parse_words(ws, ndist, names=None):
    text = " ".join(w["text"] for w in ws[:60]).lower()
    kind = "yield" if "yield per hectare" in text else ("production" if "out-turn" in text or "out turn" in text else
                                                       ("area" if "area under" in text else None))
    if not kind:
        return []
    # column-number header: the first line whose words are all integers starting "1 2"
    by_top = defaultdict(list)
    for w in ws:
        by_top[round(w["top"])].append(w)
    tops = sorted(by_top)
    col_line = None
    for t in tops:
        line = sorted(by_top[t], key=lambda w: w["x0"])
        if len(line) >= 4 and all(re.fullmatch(r"\d+", w["text"]) for w in line) and line[0]["text"] == "1" and line[1]["text"] == "2":
            col_line = (t, line[2:]); break
    if not col_line:
        return []
    ctop, cols = col_line
    cx = [(w["x0"] + w["x1"]) / 2 for w in cols]
    header = [w for w in ws if w["top"] < ctop - 2]
    sl_top = min((w["top"] for w in header if w["text"].lower().startswith("sl")), default=ctop)
    unit_line = [w["top"] for w in header if w["text"].lower() in ("(production", "(yield", "(area", "(in", "(figures")]
    units_top = min(unit_line) if unit_line else max((w["top"] for w in header if any(k in w["text"].lower() for k in ("kgs", "tonnes", "hect"))
                                                      and w["top"] < sl_top - 2), default=0)
    # crop names: every word between the units line and the column numbers that is not a season, average, unit,
    # product or row label; words stacked in the same column ("Black / Pepper") or side by side ("Red gram") are merged
    SKIPW = ("avera", "aver", "prece", "years", "bale", "kgs", "each", "ing", "kharif", "rabi", "total", "lint", "cane", "gur",
             "kapas", "pods", "kernel", "fibre", "yield", "hect", "tonnes", "production", "area")
    band = [w for w in header if units_top + 2 < w["top"] < ctop - 2 and len(w["text"]) > 1
            and w["text"].lower().strip(".") not in ("sl", "district", "no", "sl.no", "name", "of", "the", "and", "in", "nuts)", "s.no")
            and re.fullmatch(r"[A-Za-z().&-]+", w["text"]) and not w["text"].lower().strip("()").startswith(SKIPW)]
    crops = []
    for w in sorted(band, key=lambda w: (round(w["top"]), w["x0"])):
        cxw = (w["x0"] + w["x1"]) / 2
        side = next((c for c in crops if abs(c["top"] - w["top"]) < 3 and -1 < w["x0"] - c["x1"] < 7), None)
        below = next((c for c in crops if abs((c["x0"] + c["x1"]) / 2 - cxw) < 25 and 2 < w["top"] - c["bottom_top"] < 18), None)
        if side:
            side["text"] += " " + w["text"]; side["x1"] = w["x1"]
        elif below:
            below["text"] += " " + w["text"]; below["bottom_top"] = w["top"]
        else:
            crops.append({**w, "bottom_top": w["top"]})
    if not crops:
        return []
    ccent = [((c["x0"] + c["x1"]) / 2, c["text"]) for c in crops]
    seas = [w for w in header if w["text"].lower().startswith(("kharif", "rabi", "total", "prece"))]
    colinfo = []
    for x in cx:
        dist = lambda w: abs((w["x0"] + w["x1"]) / 2 - x)   # noqa: E731
        pre = [w for w in seas if w["text"].lower().startswith("prece") and dist(w) < 25]
        named = [w for w in seas if not w["text"].lower().startswith("prece") and dist(w) < 60]
        if pre:
            season = "avg5"
        elif named:
            st = min(named, key=dist)["text"].lower()
            season = next((k for k in SEASONS if st.startswith(k)), "total")
        else:
            season = "total"
        colinfo.append([None, season])
    # crop groups: a group is one crop's season columns (kharif, rabi, total, each maybe with its 5-year average);
    # a new group starts when the season order restarts. Groups get labels left to right when the counts agree,
    # otherwise the label nearest to the group's centre.
    rank = {"kharif": 0, "rabi": 1, "total": 2}
    groups, prev = [], None
    for j, (_, season) in enumerate(colinfo):
        if season != "avg5" and (prev is None or rank[season] <= rank[prev]):
            groups.append([])
        if season != "avg5":
            prev = season
        if not groups:
            groups.append([])
        groups[-1].append(j)
    labs = sorted(ccent)
    for gi, g in enumerate(groups):
        gx = sum(cx[j] for j in g) / len(g)
        name = labs[gi][1] if len(labs) == len(groups) else min(labs, key=lambda c: abs(c[0] - gx))[1]
        for j in g:
            colinfo[j][0] = name
    colinfo = [tuple(c) for c in colinfo]
    # product sub-labels under the crop name (Sugarcane: Cane / Gur; Cotton: Kapas / Lint): part of the commodity
    SUB = {"cane": "Cane", "gur": "Gur", "kapas": "Kapas", "lint": "Lint", "pods": "Pods", "kernels": "Kernels", "fibre": "Fibre"}
    subs = [w for w in header if w["text"].lower().strip("(") in SUB and w["top"] >= sl_top - 15]
    bales = [w for w in header if w["text"].lower().strip("(") in ("bales", "bale")]
    # the average column belongs to the season / product column just before it
    out_cols, units = [], []
    last, last_crop = None, None
    base_unit = {"yield": "kg/ha", "production": "t", "area": "ha"}[kind]
    for x, (crop, season) in zip(cx, colinfo):
        sub = min(subs, key=lambda w: abs((w["x0"] + w["x1"]) / 2 - x)) if subs else None
        if sub is not None and abs((sub["x0"] + sub["x1"]) / 2 - x) < 30 and season != "avg5":
            crop = f"{crop} {SUB[sub['text'].lower().strip('(')]}"
        unit = base_unit
        near = [b for b in bales if abs((b["x0"] + b["x1"]) / 2 - x) < 40]
        if kind == "production" and near:
            b = near[0]   # bale weight printed beside the word ("bales of 170 kgs each"); no weight -> not converted
            wt = [w["text"] for w in header if re.fullmatch(r"1\d\d", w["text"]) and abs(w["top"] - b["top"]) < 20
                  and abs(w["x0"] - b["x0"]) < 90]
            unit = f"bales_{wt[0]}kg" if wt else "bales"
        if season == "avg5":
            out_cols.append((last_crop or crop, (last or "total") + "_avg5")); units.append(units[-1] if units else unit)
        else:
            out_cols.append((crop, season)); units.append(unit); last, last_crop = season, crop
    # data rows: lines below the column header with numbers at column positions
    rows, rnames = [], []
    for t in tops:
        if t <= ctop + 2:
            continue
        nums = [w for w in by_top[t] if re.fullmatch(r"\d+(\.\d+)?", w["text"]) and w["x0"] > cx[0] - 25]
        if len(nums) >= max(2, len(cx) // 2):
            vals = [None] * len(cx)
            for w in nums:
                x = (w["x0"] + w["x1"]) / 2
                j = min(range(len(cx)), key=lambda k: abs(cx[k] - x))
                if abs(cx[j] - x) < 22:
                    vals[j] = float(w["text"])
            rows.append(vals)
            nm = " ".join(w["text"] for w in sorted(ws, key=lambda w: w["x0"])
                          if abs(w["top"] - t) <= 8 and w["x1"] < cx[0] - 20 and re.search(r"[A-Za-z]", w["text"]))
            rnames.append(nm)
    named = by_name(rnames, rows)
    if named:
        geos, rows = named
        ndist = len(rows) - 1
    elif len(rows) != ndist + 1:
        return [("skip", kind, len(rows))]
    else:
        geos = [names[i][1] for i in range(ndist)] + ["AP"] if names else ["N:" + d[1] for d in DISTRICTS] + ["AP"]
    # validation 1 (production and area): district values must add up to the Andhra Pradesh row (2% or 5 units).
    # Yield is never summed: it is checked in main() against production / area of the same crop, season and place.
    out = []
    for j in range(len(cx)):
        tot = rows[ndist][j]; part = sum(r[j] for r in rows[:ndist] if r[j] is not None)
        if kind == "yield":
            chk = None
        elif tot is None:
            chk = "no_state_total"
        elif sum(1 for r in rows[:ndist] if r[j] is not None) < ndist / 2:
            chk = "districts_missing"          # a lone state figure (or zeros) cannot be checked against its districts
        else:
            chk = "ok" if abs(part - tot) <= max(5, 0.02 * abs(tot)) else f"sum_mismatch({part:.0f} vs {tot:.0f})"
        crop, season = out_cols[j]
        for i, vals in enumerate(rows):
            geo = geos[i]
            if vals[j] is not None:
                out.append((kind, crop, season, geo, vals[j], units[j], chk))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf"); ap.add_argument("year", type=int); ap.add_argument("--out")
    ap.add_argument("--ocr", action="store_true", help="read the pages by OCR (PDF text without digits)")
    a = ap.parse_args()
    obs, skipped, pages = [], [], 0
    with pdfplumber.open(a.pdf) as pdf:
        import subprocess   # fast page pre-selection with pdftotext (poppler); pdfplumber only reads the table pages
        try:
            texts = subprocess.run(["pdftotext", "-layout", a.pdf, "-"], capture_output=True, text=True, timeout=600).stdout.split("\f")
        except Exception:  # noqa: BLE001
            texts = None
        for i, page in enumerate(pdf.pages):
            if texts is not None and i < len(texts) and not a.ocr:
                h = re.sub(r"\s+", " ", texts[i][:1500].lower())
                if "district" not in h or not any(k in h for k in ("yield", "out-turn", "out turn", "outturn", "area under")):
                    continue
            head = "" if a.ocr else re.sub(r"\s+", " ", (page.extract_text() or "")[:1200].lower())   # titles can wrap
            if a.ocr:
                ws = ocr_words(a.pdf, i + 1)
                head = re.sub(r"\s+", " ", " ".join(w["text"] for w in ws[:80]).lower())
                page = ws
            if "by districts" not in head or not ("yield per hectare" in head or "out-turn" in head or "out turn" in head
                                                  or "area under" in head):
                continue
            res = parse_page(page, len(DISTRICTS))
            if res and res[0][0] == "skip" and res[0][2] == len(OLD13) + 1:
                res = parse_page(page, len(OLD13), OLD13)            # older 13-district reports
            if res and res[0][0] == "skip":
                skipped.append((i + 1, res[0][1], res[0][2])); continue
            pages += 1
            for kind, crop, season, geo, v, unit, chk in res:
                key = re.sub(r"\s+", " ", re.sub(r"-\s+", "", crop.strip().lower()))     # "Cucu- mber" -> "cucumber"
                if key in SKIP_CROPS:
                    continue
                bare = re.sub(r"\s*\(.*$", "", key).strip()                             # "jasmine (malli)" -> "jasmine"
                app = CROP_MAP.get(key) or CROP_MAP.get(key.replace(" ", "")) or CROP_MAP.get(bare) or COMMODITY_TO_CROP.get(ckey(bare)) \
                    or APP.get(bare) or APP.get(re.sub(r"(es|s)$", "", bare)) or APP.get(re.sub(r"s$", "", bare))
                crop = re.sub(r"-\s+", "", crop)
                obs.append({"kind": kind, "crop": app or crop.strip().title(), "season": season, "geo": geo, "v": v, "unit": unit,
                            "chk": chk, "page": i + 1})
    # duplicates: the same key twice with different values -> neither copy is trusted
    vals = defaultdict(set)
    for o in obs:
        vals[(o["kind"], o["crop"], o["season"], o["geo"], o["unit"])].add(o["v"])
    for o in obs:
        if len(vals[(o["kind"], o["crop"], o["season"], o["geo"], o["unit"])]) > 1:
            o["chk"] = "duplicate_conflict"
    keep = {}
    for o in obs:
        k = (o["kind"], o["crop"], o["season"], o["geo"], o["unit"])
        if k not in keep or (keep[k]["chk"] != "ok" and o["chk"] == "ok"):
            keep[k] = o
    obs = list(keep.values())
    # validation 2 (yield): printed yield must equal production x 1000 / area for the same crop, season and place
    # (state yield therefore = state production / state area, never a sum or mean of district yields)
    P = {(o["crop"], o["season"], o["geo"]): o for o in obs if o["kind"] == "production" and o["unit"] == "t" and o["chk"] == "ok"}
    A = {(o["crop"], o["season"], o["geo"]): o for o in obs if o["kind"] == "area" and o["chk"] == "ok"}
    for o in obs:
        if o["kind"] != "yield" or o["chk"] == "duplicate_conflict":
            continue
        k = (o["crop"], o["season"].replace("_avg5", ""), o["geo"])
        if o["season"].endswith("_avg5"):
            o["chk"] = "yield_avg_not_checkable"; continue
        if k not in P or k not in A:
            o["chk"] = "yield_no_matching_production_or_area"; continue
        if A[k]["v"] == 0:
            o["chk"] = "ok" if o["v"] == 0 else "yield_with_zero_area"; continue
        calc = P[k]["v"] * 1000 / A[k]["v"]
        o["chk"] = "ok" if abs(calc - o["v"]) <= max(2, 0.03 * o["v"]) else f"yield_mismatch(calc {calc:.0f})"
    out = []
    for o in obs:
        ind = {"yield": "scr_yield_", "production": "scr_production_", "area": "scr_area_"}[o["kind"]] + o["season"]
        out.append(["ap_scr", ind, o["crop"], o["geo"], "A", f"{a.year}-06-01", o["v"], o["unit"], o["v"], o["unit"],
                    "valid" if o["chk"] == "ok" else "flagged", o["chk"], o["page"]])
    obs = out
    print(f"{a.pdf}: {pages} table pages parsed, {len(obs)} values ({sum(o[10] == 'valid' for o in obs)} valid, "
          f"{sum(o[10] == 'flagged' for o in obs)} flagged), skipped pages {skipped}", file=sys.stderr)
    crops = sorted({o[2] for o in obs})
    print("crops:", crops, file=sys.stderr)
    if a.out:
        json.dump(obs, open(a.out, "w"))


if __name__ == "__main__":
    main()
