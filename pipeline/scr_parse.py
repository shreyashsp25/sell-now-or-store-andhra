"""Andhra Pradesh "Season and Crop Report" (Directorate of Economics & Statistics, des.ap.gov.in) -> district yield and
production observations (Prompt 3: recent district production, 2016- , replacing nothing; APY stays as 1997-2015 history).

Tables parsed: "Detailed table V A: Yield per hectare of principal crops ... by districts" (kg/ha) and "V B: Total out-turn
of principal crops ... by districts" (tonnes). Columns are mapped by position: the printed column numbers give each column's
x position; the season label above it (Kharif / Rabi / Total / 'preceeding 5 years' average) and the crop name above the
column group decide what it is. Rows are the district rows in the report's order plus the Andhra Pradesh total; a page is
used only if it has exactly districts + 1 numeric rows. Blank cells stay missing (never 0).

  python3 pipeline/scr_parse.py SEASONANDCROPREPORT_2024_25.pdf 2024 --out scr_2024.json
Output rows: [source_id, indicator, commodity, geo, period, obs_date, value, unit, value_orig, unit_orig, status]
"""
import argparse, json, re, sys
from collections import defaultdict
import pdfplumber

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
    "paddy": "Paddy", "rice": "Paddy", "wheat": "Wheat", "jowar": "Jowar", "bajra": "Bajra", "maize": "Maize", "ragi": "Ragi",
    "korra": "Foxtail Millet", "redgram": "Red Gram", "red gram": "Red Gram", "greengram": "Green Gram", "green gram": "Green Gram",
    "blackgram": "Black Gram", "black gram": "Black Gram", "bengalgram": "Bengal Gram", "bengal gram": "Bengal Gram",
    "horsegram": "Horse Gram", "horse gram": "Horse Gram", "groundnut": "Groundnut", "ground nut": "Groundnut", "sesamum": "Sesame",
    "gingelly": "Sesame", "sunflower": "Sunflower", "castor": "Castor Seed", "soyabean": "Soyabean", "soybean": "Soyabean",
    "cotton": "Cotton", "chillies": "Dry Chillies", "chillies dry": "Dry Chillies", "chilli": "Dry Chillies", "turmeric": "Turmeric",
    "sugarcane": "Jaggery", "tobacco": "Tobacco", "onion": "Onion", "coriander": "Coriander Seed", "mesta": "Mesta", "safflower": "Safflower",
    "sesamum (gingelly)": "Sesame", "sesamum (gingely)": "Sesame", "coconut(in": "Coconut", "custard": "Custard Apple",
    "rape and": "Mustard", "cowgram": "Cowpea", "ajwain": "Ajwain", "rajma beans": "Rajma"}
SEASONS = ("kharif", "rabi", "total")


def words_lines(page):
    ws = page.extract_words(keep_blank_chars=False, use_text_flow=False)
    return ws


def parse_page(page, ndist, names=None):
    ws = words_lines(page)
    text = " ".join(w["text"] for w in ws[:60]).lower()
    kind = "yield" if "yield per hectare" in text else ("production" if "out-turn" in text or "out turn" in text else None)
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
    units_top = max((w["top"] for w in header if "kgs" in w["text"].lower() or "tonnes" in w["text"].lower()), default=0)
    sl_top = min((w["top"] for w in header if w["text"].lower().startswith("sl")), default=ctop)
    labels = [w for w in header if units_top + 2 < w["top"] < sl_top - 2 and re.fullmatch(r"[A-Za-z().&-]+", w["text"])
              and w["text"].lower() not in ("average", "avera", "aver", "averag", "of", "the")]
    # merge adjacent crop-name words on the same line ("Red gram", "Ground nut")
    crops = []
    for w in sorted(labels, key=lambda w: (round(w["top"]), w["x0"])):
        if crops and abs(crops[-1]["top"] - w["top"]) < 3 and w["x0"] - crops[-1]["x1"] < 12:
            crops[-1] = {**crops[-1], "text": crops[-1]["text"] + " " + w["text"], "x1": w["x1"]}
        else:
            crops.append(dict(w))
    if not crops:
        return []
    ccent = [((c["x0"] + c["x1"]) / 2, c["text"]) for c in crops]
    seas = [w for w in header if w["text"].lower().startswith(("kharif", "rabi", "total", "precee", "preceed"))]
    colinfo = []
    for x in cx:
        s = min(seas, key=lambda w: abs((w["x0"] + w["x1"]) / 2 - x)) if seas else None
        st = s["text"].lower() if s else "total"
        season = "avg5" if st.startswith("prece") else next((k for k in SEASONS if st.startswith(k)), "total")
        # crop: the label whose centre is nearest among those to the left-or-over this column group (midpoint boundaries)
        crop = min(ccent, key=lambda c: abs(c[0] - x))[1]
        bounds = sorted(c[0] for c in ccent)
        idx = sum(1 for i in range(len(bounds) - 1) if x > (bounds[i] + bounds[i + 1]) / 2)
        crop = sorted(ccent)[idx][1]
        colinfo.append((crop, season))
    # the average column belongs to the season column just before it
    out_cols = []
    last = None
    for crop, season in colinfo:
        if season == "avg5":
            out_cols.append((crop, (last or "total") + "_avg5"))
        else:
            out_cols.append((crop, season)); last = season
    # data rows: lines below the column header with numbers at column positions
    rows = []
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
    if len(rows) != ndist + 1:
        return [("skip", kind, len(rows))]
    # validation: production columns must add up to the Andhra Pradesh row (within 2% or 5 t); yield pages are trusted only
    # when the page has a single crop (multi-crop yield pages cannot be checked this way)
    ncrops = len({c for c, _ in out_cols})
    ok_col = []
    for j in range(len(cx)):
        if kind == "production":
            tot = rows[ndist][j]; part = sum(r[j] for r in rows[:ndist] if r[j] is not None)
            ok_col.append(tot is not None and abs(part - tot) <= max(5, 0.02 * abs(tot)))
        else:
            ok_col.append(ncrops == 1)
    out = []
    for i, vals in enumerate(rows):
        geo = "AP" if i == ndist else (names[i][1] if names else "N:" + DISTRICTS[i][1])
        for j, ((crop, season), v) in enumerate(zip(out_cols, vals)):
            if v is not None:
                out.append((kind, crop, season, geo, v, "valid" if ok_col[j] else "flagged"))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf"); ap.add_argument("year", type=int); ap.add_argument("--out")
    a = ap.parse_args()
    obs, skipped, pages = [], [], 0
    with pdfplumber.open(a.pdf) as pdf:
        for i, page in enumerate(pdf.pages):
            head = (page.extract_text() or "")[:900].lower()
            if "by districts" not in head or not ("yield per hectare" in head or "out-turn" in head or "out turn" in head):
                continue
            res = parse_page(page, len(DISTRICTS))
            if res and res[0][0] == "skip" and res[0][2] == len(OLD13) + 1:
                res = parse_page(page, len(OLD13), OLD13)            # older 13-district reports
            if res and res[0][0] == "skip":
                skipped.append((i + 1, res[0][1], res[0][2])); continue
            pages += 1
            for kind, crop, season, geo, v, st in res:
                key = re.sub(r"\s+", " ", crop.strip().lower())
                if key in SKIP_CROPS:
                    continue
                app = CROP_MAP.get(key) or CROP_MAP.get(key.replace(" ", ""))
                unit = "kg/ha" if kind == "yield" else "t"
                ind = f"scr_{'yield' if kind == 'yield' else 'production'}_{season}"
                obs.append(["ap_scr", ind, app or crop.strip().title(), geo, "A", f"{a.year}-06-01", v, unit, v, unit, st])
    # the same key twice with different values: neither copy can be trusted
    from collections import defaultdict
    seen = defaultdict(set)
    for o in obs:
        seen[(o[1], o[2], o[3])].add(o[6])
    bad = {k for k, v in seen.items() if len(v) > 1}
    for o in obs:
        if (o[1], o[2], o[3]) in bad:
            o[10] = "flagged"
    keep = {}
    for o in obs:                         # one row per key: a valid copy wins over a flagged one
        k = (o[1], o[2], o[3])
        if k not in keep or (keep[k][10] == "flagged" and o[10] == "valid"):
            keep[k] = o
    obs = list(keep.values())
    print(f"{a.pdf}: {pages} table pages parsed, {len(obs)} values ({sum(o[10] == 'valid' for o in obs)} valid, "
          f"{sum(o[10] == 'flagged' for o in obs)} flagged), skipped pages {skipped}", file=sys.stderr)
    crops = sorted({o[2] for o in obs})
    print("crops:", crops, file=sys.stderr)
    if a.out:
        json.dump(obs, open(a.out, "w"))


if __name__ == "__main__":
    main()
