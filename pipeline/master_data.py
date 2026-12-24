"""Agricultural master data for Andhra Pradesh: districts, mandals, district lineage, market directory, market aliases,
market-commodity history. Independent of today's prices.

Inputs (data/master/, see data/master/SOURCES.md):
  lgd_districts.json, lgd_subdistricts.json  - current LGD districts (28) and mandals (688)
  ap_subdistricts_lgd_pre2022.csv                 - LGD export before the 2022 reorganisation: each mandal's 13-scheme district
  amc_list_republished.csv                   - 191 Agricultural Market Committees (department list, republished)
  data/andhra_all_years_raw.parquet          - Agmarknet 2001-2026 archive (market, district, commodity, dates)
  live Agmarknet rows (public.mandi_prices, read through the REST API with the public key)

Output: supabase/master_data.sql (loaded after supabase/master_schema.sql) and data/master/resolution_report.json.
Nothing is guessed: a market whose district cannot be shown from LGD mandals or Agmarknet's current reporting district is
written with district = null and queued for review.

Run: SUPABASE_URL=... SUPABASE_ANON_KEY=... python pipeline/master_data.py
"""
import csv, json, os, re, sys, collections, datetime, urllib.request
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = os.path.join(ROOT, "data", "master")
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
from produce import COMMODITY_TO_CROP, key as pkey  # noqa: E402  (commodity name -> crop)

# ------------------------------------------------------------------------------------------------ name keys
def key(s: str) -> str:
    """Spelling-tolerant key for Indian place names written in English (Telugu transliteration varies)."""
    s = s.lower()
    s = re.sub(r"[^a-z]", "", s)
    for a, b in [("th", "t"), ("dh", "d"), ("bh", "b"), ("kh", "k"), ("gh", "g"), ("ph", "p"), ("sh", "s"), ("ch", "c"),
                 ("w", "v"), ("y", "i"), ("z", "j"), ("ee", "i"), ("oo", "u"), ("aa", "a"), ("ou", "u")]:
        s = s.replace(a, b)
    s = re.sub(r"(.)\1+", r"\1", s)                         # doubled letters
    s = re.sub(r"(peta|pet|pete)$", "pet", s)
    s = re.sub(r"(puram|pur|puramu)$", "pur", s)
    s = re.sub(r"(palli|palle|pali|paly|pale)$", "pali", s)
    s = re.sub(r"(gudem)$", "gudem", s)
    s = re.sub(r"(uru|ur|uru)$", "ur", s)
    s = re.sub(r"[aeiou]$", "", s)                          # trailing vowel (Kodumur/Kodumuru, Gooty/Gooti)
    return s

# a few spellings that the key cannot join; each pair was checked by hand against LGD mandal names
TOWN_ALIASES = {   # source spelling -> exact LGD mandal name; every pair checked by hand on 18 Dec 2026 (see SOURCES.md)
    "Rajahmundry": "Rajamahendravaram", "Rajhmundry": "Rajamahendravaram", "Cuddapah": "Kadapa", "Vijayanagaram": "Vizianagaram",
    "Ananthapur": "Anantapur", "Anantapuramu": "Anantapur", "Yellamanchili": "Yelamanchili", "Yelamanchali": "Yelamanchili",
    "Bhimunipatnam": "Bheemunipatnam", "Narsaraopeta": "Narasaraopet", "Jaggayyapeta": "Jaggaiahpeta", "Jaggaiahpet": "Jaggaiahpeta",
    "Akiveedu": "Akividu", "Akivudu": "Akividu", "Gajapathinagarm": "Gajapathinagaram", "Pulivendla": "Pulivendula",
    "Pulivendala": "Pulivendula", "Siddavatam": "Sidhout", "Sidhavatam": "Sidhout", "Kalyandurg": "Kalyanadurg", "Kalyanadurg": "Kalyanadurg",
    "Tanakallu": "Tanakal", "Tenakallu": "Tanakal", "Urvakonda": "Uravakonda", "Railway Koduru": "Kodur",
    "L.R.Palli": "Lakkireddipalli", "Lakkireddipally": "Lakkireddipalli", "M. Cheruvu": "Mulakalacheruvu", "S.R.Puram": "Srirangarajapuram",
    "B.N.Kandriga": "Buchinaidu Kandriga", "Thiruchanur": "Tirupati (Rural)", "Bangarupalyam": "Bangarupalem", "Y. Palem": "Yerragondapalem",
    "Madipadu": "Maddipadu", "Rampachodvaram": "Rampachodavaram", "Ravulapelem": "Ravulapalem", "Simhadhripuram": "Simhadripuram",
    "Ungatur": "Unguturu", "Sampara": "Kakinada (Rural)", "Kakinada Rural": "Kakinada (Rural)", "Kakinada Urban": "Kakinada (Urban)",
    "Palakole": "Palacole", "Nuzvid": "Nuzividu", "Proddatur": "Proddutur", "Koilkunta": "Koilakuntla", "Koilkuntla": "Koilakuntla",
    "Tellarevu": "Tallarevu", "Narsapuram": "Narasapuram", "Pedagantiyada": "Pedagantyada", "Krosur": "Krosuru", "Ipur": "Ipuru",
    "B.Kothakota": "Beerongi Kothakota", "Chilakaluripeta": "Chilakaluripet", "Sattanapalli": "Sattenapalle",
    "Kotabommali": "Kotabommali", "Kothabommali": "Kotabommali", "Pidugurala": "Piduguralla", "Kanchekacherla": "Kanchikacherla", "Chittor": "Chittoor",
}
COMMITTEE_FIX = {   # (name in the AMC list, its old district) -> LGD mandal; each checked by hand against LGD on 18 Dec 2026
    ("Penugonda", "Anantapur"): "Penukonda", ("Rompicherla", "Guntur"): "Rompicharla", ("Kondepi", "Prakasam"): "Kondapi",
    ("Chintalapalli", "Visakhapatnam"): "Chinthapalli", ("Divi", "Krishna"): "Avanigadda", ("Malleswaram", "Krishna"): "Bantumilli",
}
HQ_OF = {  # Agmarknet "Divi (HQ-Avanigadda)": the yard is at the HQ town
    "divi": "avanigadda", "ghantsala": "kodali", "malleswaram": "bantumilli", "movva": "kuchipudi", "penamaluru": "kankipadu",
}

_ALIAS_KEYS = {key(a): b for a, b in TOWN_ALIASES.items()}
_BASE = re.compile(r"\s*\(?\b(rural|urban|east|west|north|south|central)\b\)?\s*$", re.I)

def base_name(name: str) -> str:
    """LGD splits cities into 'Kurnool Urban/Rural', 'Guntur East/West'; 'Chilakaluripet H/O.Purushotha Patnam'."""
    n = re.split(r"\s+H/O\b", name)[0]
    return _BASE.sub("", n).strip()

def town_key(name: str) -> str:
    n = base_name(name.strip())
    return key(base_name(_ALIAS_KEYS.get(key(n), n)))

# ------------------------------------------------------------------------------------------------ geography
def load_geo():
    dist = json.load(open(os.path.join(M, "lgd_districts.json")))["data"]
    mand = json.load(open(os.path.join(M, "lgd_subdistricts.json")))["data"]
    old = {r["Sub-District Code"]: r for r in csv.DictReader(open(os.path.join(M, "ap_subdistricts_lgd_pre2022.csv"))) if r["State Code"] == "28"}
    return dist, mand, old

OLD13 = {  # LGD district code (pre-2022) -> 13-scheme district name used in the archive and the models
    "502": "Anantapur", "503": "Chittor", "504": "Cuddapah", "505": "East Godavari", "506": "Guntur", "510": "Krishna",
    "511": "Kurnool", "515": "Nellore", "517": "Prakasam", "519": "Srikakulam", "520": "Visakhapatnam",
    "521": "Vijayanagaram", "523": "West Godavari"}

DISTRICT_TE = {  # Telugu district names: standard spellings (to be reviewed by a Telugu reader; flagged te_checked=false)
    "502": "అనంతపురం", "503": "చిత్తూరు", "504": "వైఎస్ఆర్ కడప", "505": "తూర్పు గోదావరి", "506": "గుంటూరు", "510": "కృష్ణా",
    "511": "కర్నూలు", "515": "శ్రీ పొట్టి శ్రీరాములు నెల్లూరు", "517": "ప్రకాశం", "519": "శ్రీకాకుళం", "520": "విశాఖపట్నం",
    "521": "విజయనగరం", "523": "పశ్చిమ గోదావరి", "743": "పార్వతీపురం మన్యం", "744": "అనకాపల్లి", "745": "అల్లూరి సీతారామరాజు",
    "746": "కాకినాడ", "747": "డా. బి.ఆర్. అంబేద్కర్ కోనసీమ", "748": "ఏలూరు", "749": "ఎన్టీఆర్", "750": "బాపట్ల", "751": "పల్నాడు",
    "752": "తిరుపతి", "753": "అన్నమయ్య", "754": "శ్రీ సత్యసాయి", "755": "నంద్యాల", "790": "మార్కాపురం", "791": "పోలవరం"}
DISTRICT_NAME = {  # display names (LGD spelling, title case fixed)
    "502": "Ananthapuramu", "503": "Chittoor", "504": "YSR Kadapa", "505": "East Godavari", "506": "Guntur", "510": "Krishna",
    "511": "Kurnool", "515": "Sri Potti Sriramulu Nellore", "517": "Prakasam", "519": "Srikakulam", "520": "Visakhapatnam",
    "521": "Vizianagaram", "523": "West Godavari", "743": "Parvathipuram Manyam", "744": "Anakapalli", "745": "Alluri Sitharama Raju",
    "746": "Kakinada", "747": "Dr. B.R. Ambedkar Konaseema", "748": "Eluru", "749": "NTR", "750": "Bapatla", "751": "Palnadu",
    "752": "Tirupati", "753": "Annamayya", "754": "Sri Sathya Sai", "755": "Nandyal", "790": "Markapuram", "791": "Polavaram"}
SHORT = {"745": "ALL", "744": "AKP", "502": "ANA", "753": "ANN", "750": "BAP", "503": "CHI", "747": "KON", "505": "EAS", "748": "ELU",
         "506": "GUN", "746": "KAK", "510": "KRI", "511": "KUR", "790": "MAR", "755": "NAN", "515": "NEL", "749": "NTR", "751": "PAL",
         "743": "PAR", "791": "POL", "517": "PRA", "519": "SRI", "754": "SSS", "752": "TIR", "520": "VSP", "521": "VIZ", "523": "WES", "504": "CUD"}
HQ = {"745": "Paderu", "744": "Anakapalli", "502": "Anantapuram", "753": "Madanapalle", "750": "Bapatla", "503": "Chittoor", "747": "Amalapuram",
      "505": "Rajamahendravaram", "748": "Eluru", "506": "Guntur", "746": "Kakinada", "510": "Machilipatnam", "511": "Kurnool", "790": "Markapuram",
      "755": "Nandyal", "515": "Nellore", "749": "Vijayawada", "751": "Narasaraopeta", "743": "Parvathipuram", "791": "Rampachodavaram",
      "517": "Ongole", "519": "Srikakulam", "754": "Puttaparthi", "752": "Tirupati", "520": "Visakhapatnam", "521": "Vizianagaram",
      "523": "Bhimavaram", "504": "Kadapa"}

# every district spelling met in Agmarknet (current scheme from 22 Jul 2026, older rows mix the 13- and 26-district schemes)
CURRENT_ALIASES = {
    "Alluri Sitharama Raju": "745", "Anakapally": "744", "Anakapalli": "744", "Ananthapuramu": "502", "Anantapuramu": "502",
    "Annamayya": "753", "Bapatla": "750", "Chittor": "503", "Chittoor": "503", "Dr.B.R.A.Konaseema": "747", "Konaseema": "747",
    "Dr. B.R. Ambedkar Konaseema": "747", "East Godavari": "505", "Eluru": "748", "Guntur": "506", "YSR Kadapa": "504",
    "Kadapa": "504", "Kakinada": "746", "Krishna": "510", "Kurnool": "511", "Parvathipuram Manyam": "743", "Markapuram": "790",
    "Nandyal": "755", "SPSR Nellore": "515", "Sri Potti Sriramulu Nellore": "515", "NTR": "749", "Ntr": "749", "Palnadu": "751",
    "Polavaram": "791", "Prakasam": "517", "Tirupathi": "752", "Tirupati": "752", "Srikakulam": "519", "Sri Sathya Sai": "754",
    "Visakhapatnam": "520", "Vijayanagaram": "521", "Vizianagaram": "521", "West Godavari": "523"}
OLD_ALIASES = {"Anantapur": "Anantapur", "Chittor": "Chittor", "Cuddapah": "Cuddapah", "East Godavari": "East Godavari",
               "Guntur": "Guntur", "Krishna": "Krishna", "Kurnool": "Kurnool", "Nellore": "Nellore", "Prakasam": "Prakasam",
               "Srikakulam": "Srikakulam", "Vijayanagaram": "Vijayanagaram", "Visakhapatnam": "Visakhapatnam", "West Godavari": "West Godavari"}
CURRENT_FROM = "2026-07-22"   # first day Agmarknet reported every AP market under its current district (checked in mandi_prices)

# ------------------------------------------------------------------------------------------------ market names
def parse_market(raw: str):
    """-> (town, kind, parent_town, disambiguator) from an Agmarknet market name."""
    s = raw.strip()
    kind, parent, dis = "yard", None, None
    m = re.match(r"(.+?)\s+Sub-?yard of AMC\s+(.+)$", s, re.I)
    if m:
        return m.group(1).strip(), "sub_yard", m.group(2).strip(), None
    if re.search(r"rythu\s*bazar|,\s*rbz|\(rbz\)", s, re.I):
        parts = [p.strip() for p in re.split(r",", re.sub(r"\(?rythu\s*bazar\)?", ",RBZ", s, flags=re.I)) if p.strip()]
        i = next(i for i, p in enumerate(parts) if p.upper() == "RBZ")
        place, after = parts[0], [p for p in parts[i + 1:] if p] or ([parts[i - 1]] if i > 1 else [])
        m = re.match(r"(.+?)\s*\((.+?)\)", place)
        city = after[-1] if after else (m.group(2) if m and not re.search(r"\d|mkt|play|tmpl|nataraj", m.group(2), re.I) else None)
        loc = re.sub(r"-I+$", "", (m.group(1) if m else place).strip())
        return loc, "rythu_bazar", city, None
    s = re.sub(r"\s+APMC\b.*$", "", s, flags=re.I)                       # "Ravulapalem (Kothapeta APMC)" handled below
    m = re.match(r"(.+?)\s*\((?:HQ-?\s*|H/Q\s*)(.+?)\)", s, re.I) or re.match(r"(.+?)\s+H/Q\s+(.+)$", s, re.I)
    if m:   # committee name + HQ town: the yard is at the HQ town
        return m.group(2).strip(), kind, m.group(1).strip(), None
    m = re.match(r"(.+?)\s*\((.+?)\)\s*$", s)
    if m:
        inner = m.group(2)
        if re.search(r"district|sps|nellore|nandyal", inner, re.I):
            dis = inner
        elif re.search(r"urban|rural", inner, re.I):
            return f"{m.group(1).strip()} {inner.strip()}", kind, None, None
        elif re.search(r"apmc|kothapeta", inner, re.I):
            return m.group(1).strip(), kind, inner.replace("APMC", "").strip(), None
        s = m.group(1)
    s = re.sub(r"\s+Hqs?$", "", s.strip(" ,"), flags=re.I)
    if key(s) in {key(k) for k in HQ_OF}:
        hq = next(v for k, v in HQ_OF.items() if key(k) == key(s))
        return hq.title(), kind, s, None
    return s, kind, parent, dis

# ------------------------------------------------------------------------------------------------ live rows
# the archive (data/andhra_all_years_raw.parquet) ends on 20 Apr 2026; older rows in mandi_prices come from the 10-year
# backfill of the same Agmarknet resource and would count each observation twice
LIVE_FROM = "2026-04-21"


def fetch_live():
    url, k = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_ANON_KEY", "")
    if not url or not k:
        sys.exit("SUPABASE_URL / SUPABASE_ANON_KEY needed (public read of mandi_prices)")
    rows, start = [], 0
    while True:
        req = urllib.request.Request(f"{url}/rest/v1/mandi_prices?select=market,district,commodity,crop,arrival_date&arrival_date=gte.{LIVE_FROM}&order=arrival_date,market,commodity,variety,grade",
                                     headers={"apikey": k, "Authorization": f"Bearer {k}", "Range-Unit": "items", "Range": f"{start}-{start + 999}"})
        chunk = json.load(urllib.request.urlopen(req, timeout=90))
        rows += chunk
        if len(chunk) < 1000:
            return pd.DataFrame(rows)
        start += 1000

def main():
    dist, mand, old = load_geo()
    assert len(dist) == 28 and len(mand) == 688, (len(dist), len(mand))
    # mandal index: town key -> [(mandal code, mandal name, current district, old 13-scheme district)]
    midx = collections.defaultdict(list)
    mandal_rows = []
    for x in mand:
        o = old.get(x["code"])
        od = OLD13.get(o["District Code"]) if o else None
        mandal_rows.append({"code": x["code"], "name": x["name"], "district": x["district_code"], "old_district": od,
                            "census2011": o["Census 2011 Code"] if o else None})
        midx[town_key(x["name"])].append((x["code"], x["name"], x["district_code"], od))
        if base_name(x["name"]) != x["name"]:
            midx[key(base_name(x["name"]))].append((x["code"], x["name"], x["district_code"], od))
    # lineage: old district -> current district, counted in mandals (LGD membership)
    lineage = collections.Counter((m["old_district"], m["district"]) for m in mandal_rows if m["old_district"])
    old_to_cur = collections.defaultdict(set)
    for (o, c) in lineage: old_to_cur[o].add(c)

    # ---- observations: live + archive
    live = fetch_live()
    live["source"] = "agmarknet_live"
    arch = pd.read_parquet(os.path.join(ROOT, "data", "andhra_all_years_raw.parquet"), columns=["District", "Market", "Commodity", "Arrival_Date"])
    arch = arch.rename(columns={"District": "district", "Market": "market", "Commodity": "commodity", "Arrival_Date": "arrival_date"})
    arch["arrival_date"] = pd.to_datetime(arch["arrival_date"], dayfirst=True, errors="coerce").dt.strftime("%Y-%m-%d")
    arch["crop"] = arch["commodity"].map(lambda c: COMMODITY_TO_CROP.get(pkey(str(c))))
    arch["source"] = "agmarknet_archive"
    obs = pd.concat([live[["market", "district", "commodity", "crop", "arrival_date", "source"]], arch], ignore_index=True)
    obs = obs.dropna(subset=["market", "arrival_date"])

    # ---- one entry per source market name
    names = obs.groupby("market").agg(first=("arrival_date", "min"), last=("arrival_date", "max"), n=("arrival_date", "size")).reset_index()
    cur_dist = (obs[(obs.source == "agmarknet_live") & (obs.arrival_date >= CURRENT_FROM)]
                .groupby(["market", "district"]).size().reset_index(name="n"))
    old_dist = obs[obs.source == "agmarknet_archive"].groupby(["market", "district"]).size().reset_index(name="n")
    pre_live = obs[(obs.source == "agmarknet_live") & (obs.arrival_date < CURRENT_FROM)].groupby(["market", "district"]).size().reset_index(name="n")

    resolved, review = [], []
    rows_iter = []
    for _, r in names.iterrows():
        cdr = cur_dist[cur_dist.market == r["market"]]
        cds = {CURRENT_ALIASES.get(d) for d in cdr.district if CURRENT_ALIASES.get(d)}
        if len(cds) > 1:     # e.g. Rompicherla (Chittoor) and Rompicherla (Palnadu): two markets, told apart by district
            for d in cdr.district:
                rows_iter.append((r, d))
        else:
            rows_iter.append((r, None))
    for r, only_d in rows_iter:
        raw = r["market"]
        town, kind, parent, dis = parse_market(raw)
        if "," in town and kind != "rythu_bazar":     # "Mulagada,Visakhapatnam": place, city
            town, parent = [p.strip() for p in town.split(",")][0], [p.strip() for p in town.split(",")][-1]
        town = re.sub(r"-I+$", "", town).strip()      # "Eluru-II"
        tk = town_key(town)
        cands = midx.get(tk, [])
        via = "town"
        if not cands and parent:          # HQ village not a mandal (Kuchipudi -> Movva), or a Rythu Bazar locality -> its city
            cands = midx.get(town_key(parent), []); via = "parent"
        if kind == "rythu_bazar":
            town = f"{town} Rythu Bazar" + (f", {parent}" if parent and key(parent) != key(town) else "")
        cd = cur_dist[(cur_dist.market == raw) & ((cur_dist.district == only_d) if only_d else True)].sort_values("n", ascending=False)
        reported_cur = [CURRENT_ALIASES.get(d) for d in cd.district if CURRENT_ALIASES.get(d)]
        od_names = list(old_dist[old_dist.market == raw].district) + [d for d in pre_live[pre_live.market == raw].district if d in OLD_ALIASES]
        reported_old = sorted({OLD_ALIASES[d] for d in od_names if d in OLD_ALIASES})
        # candidates consistent with what the source reported
        if dis:
            dk = key(dis)
            cands = [c for c in cands if dk.startswith(key(DISTRICT_NAME[c[2]])[:4]) or (("nel" in dk or "sps" in dk) and c[2] == "515") or ("nand" in dk and c[2] == "755")] or cands
        if reported_cur:
            cands_c = [c for c in cands if c[2] == reported_cur[0]]
        else:
            cands_c = [c for c in cands if not reported_old or c[3] in reported_old or c[3] is None]
        district, mandal, basis, conf = None, None, None, None
        if reported_cur:
            district = reported_cur[0]; basis = "agmarknet_current_district"
            if cands_c:
                mandal = cands_c[0][0]; conf = "high"
            else:
                conf = "medium"   # district from the source; town not matched to an LGD mandal (e.g. a village yard)
        elif len({c[2] for c in cands_c}) == 1:
            district, mandal = cands_c[0][2], cands_c[0][0]; basis = "lgd_mandal_name"; conf = "high" if reported_old else "medium"
        else:
            basis = "unresolved"
        if len(set(reported_cur)) > 1:
            conf = "low"
        if via == "parent" and kind != "rythu_bazar" and conf == "high":
            conf = "medium"
        entry = {"source_name": raw + (f"|{only_d}" if only_d else ""), "town": town, "town_key": tk, "kind": kind, "parent_town": parent, "district": district,
                 "mandal": mandal, "basis": basis, "confidence": conf, "reported_current": sorted(set(reported_cur)),
                 "reported_old": reported_old, "first": r["first"], "last": r["last"], "n": int(r["n"])}
        resolved.append(entry)
        if basis == "unresolved" or conf == "low":
            review.append(entry)

    for e in resolved:
        if e["district"] is None and e["reported_old"]:
            hits = {(x["district"], x["mandal"]) for x in resolved if x["district"] and x["town_key"] == e["town_key"] and x["kind"] == e["kind"]
                    and any(e2 in old_to_cur and x["district"] in old_to_cur[e2] for e2 in e["reported_old"])}
            if len(hits) == 1:
                e["district"], e["mandal"] = next(iter(hits)); e["basis"] = "same_name_as_resolved_market"; e["confidence"] = "medium"
    review = [e for e in resolved if e["basis"] == "unresolved" or e["confidence"] == "low"]

    # ---- canonical markets: same town + same district + same kind = one market
    markets, alias_of = {}, {}
    for e in resolved:
        if e["district"] is None and not e["reported_old"]:
            continue
        mid = f'{e["town_key"]}-{e["district"] or ("old:" + "/".join(e["reported_old"]))}-{e["kind"]}'
        m = markets.setdefault(mid, {"id": mid, "name": e["town"], "kind": e["kind"], "district": e["district"], "mandal": e["mandal"],
                                     "old_districts": set(), "parent_town": e["parent_town"], "basis": e["basis"], "confidence": e["confidence"],
                                     "first": e["first"], "last": e["last"], "n": 0, "names": []})
        m["old_districts"].update(e["reported_old"]); m["n"] += e["n"]; m["names"].append(e["source_name"])
        m["first"] = min(m["first"], e["first"]); m["last"] = max(m["last"], e["last"])
        if e["last"] >= m["last"] and len(e["town"]) >= 3: m["name"] = e["town"] if m["name"].isupper() else m["name"]
        alias_of[e["source_name"]] = mid

    # ---- committees (AMC list) linked to markets by town and old district
    amcs = list(csv.DictReader(open(os.path.join(M, "amc_list_republished.csv"))))
    old_norm = {"Vishakapatnam": "Visakhapatnam", "Kadapa": "Cuddapah", "Ananthapur": "Anantapur", "Chittor": "Chittor"}
    committees = []
    seen = set()
    for a in amcs:
        od = old_norm.get(a["old_district"], a["old_district"])
        nm = re.sub(r"\((New|HQ)\)", "", a["amc"]).strip()
        hq = None
        m2 = re.match(r"(.+?)\s+\(HQ\)\s+(.+)", a["amc"])
        if m2: nm, hq = m2.group(1).strip(), m2.group(2).strip()
        tk = town_key(COMMITTEE_FIX.get((nm, od)) or hq or nm)
        if (tk, od) in seen:          # the published list repeats Visakhapatnam twice
            continue
        seen.add((tk, od))
        cands = [c for c in midx.get(tk, []) if c[3] == od]
        district = cands[0][2] if len({c[2] for c in cands}) == 1 else None
        yard = next((mid for mid, m in markets.items() if m["kind"] in ("yard",) and key_eq(m, tk, district, od)), None)
        cid = f"amc-{tk}-{od.lower().replace(' ', '')}"
        committees.append({"id": cid, "name": nm + (f" (HQ {hq})" if hq else ""), "town_key": tk, "old_district": od,
                           "district": district or (markets[yard]["district"] if yard else None), "mandal": cands[0][0] if len(cands) == 1 else None,
                           "basis": "lgd_mandal_name" if district else ("via_yard" if yard else "unresolved"), "yard": yard, "serial": a["serial"],
                           "new": "(New)" in a["amc"]})
    for c in committees:
        if c["yard"]:
            markets[c["yard"]]["committee"] = c["id"]
    for m in markets.values():   # sub-yards point at their committee
        if m["kind"] == "sub_yard" and m["parent_town"]:
            pk = town_key(m["parent_town"])
            c = next((c for c in committees if c["town_key"] == pk), None)
            if c: m["committee"] = c["id"]

    write_sql(dist, mandal_rows, lineage, markets, alias_of, committees, obs, resolved)
    write_json(dist, mandal_rows, markets, alias_of, committees, obs)
    rep = {"districts": len(dist), "mandals": len(mand), "mandals_with_old_district": sum(1 for m in mandal_rows if m["old_district"]),
           "source_market_names": len(resolved), "canonical_markets": len(markets), "committees": len(committees),
           "committees_with_district": sum(1 for c in committees if c["district"]), "committees_linked_to_yard": sum(1 for c in committees if c["yard"]),
           "markets_by_basis": collections.Counter(m["basis"] for m in markets.values()),
           "markets_by_confidence": collections.Counter(str(m["confidence"]) for m in markets.values()),
           "markets_without_district": sum(1 for m in markets.values() if not m["district"]), "review": len(review),
           "review_items": [{k: e[k] for k in ("source_name", "town", "basis", "reported_current", "reported_old")} for e in review]}
    json.dump(rep, open(os.path.join(M, "resolution_report.json"), "w"), indent=1, default=list)
    print(json.dumps({k: v for k, v in rep.items() if k != "review_items"}, indent=1, default=dict))

def key_eq(m, tk, district, od):
    return town_key(m["name"]) == tk and ((district and m["district"] == district) or (not district and od in m["old_districts"]))

# ------------------------------------------------------------------------------------------------ JSON (app + database import)
def place_details():
    """Map points and Telugu names (data/master/market_places.csv, data/master/district_hq_coords.json; see SOURCES.md):
    mandi points from Wikidata / GeoNames matched to the mandi's district; Telugu names from Wikidata, else written in
    Telugu letters by pipeline/telugu_letters.py (te_src = translit, to be checked)."""
    import csv as _csv
    places, hq = {}, {}
    p = os.path.join(ROOT, "data", "master", "market_places.csv")
    if os.path.exists(p):
        for r in _csv.DictReader(open(p, encoding="utf-8")):
            places[r["id"]] = r
    h = os.path.join(ROOT, "data", "master", "district_hq_coords.json")
    if os.path.exists(h):
        hq = json.load(open(h))
    return places, hq

def check_places(markets_out, districts_out, limit_km=130):
    """A mandi's map point must lie near its own district (the farthest real one, Sompeta, is ~105 km from Srikakulam).
    Stops the build otherwise: two same-name places once put Parvathipuram ~500 km and Madanapalle ~80 km off."""
    import math
    def hav(a, b):
        r = math.pi / 180; dl = (b[0] - a[0]) * r; dn = (b[1] - a[1]) * r
        h = math.sin(dl / 2) ** 2 + math.cos(a[0] * r) * math.cos(b[0] * r) * math.sin(dn / 2) ** 2
        return 2 * 6371 * math.asin(math.sqrt(h))
    centre = {d["lgd"]: (d["lat"], d["lon"]) for d in districts_out if d.get("lat") is not None}
    bad = [f'{m["name"]} ({m["district"]}): {hav((m["lat"], m["lon"]), centre[m["district"]]):.0f} km'
           for m in markets_out if m.get("lat") is not None and m["district"] in centre and hav((m["lat"], m["lon"]), centre[m["district"]]) > limit_km]
    ap = [d["name"] for d in districts_out if d.get("lat") is not None and not (12.5 <= d["lat"] <= 19.3 and 76.6 <= d["lon"] <= 84.9)]
    if bad or ap:
        raise SystemExit("map points too far from their district (fix data/master/market_places.csv or district_hq_coords.json): " + "; ".join(bad + ap))

def write_json(dist, mandal_rows, markets, alias_of, committees, obs):
    places, hq = place_details()
    today = datetime.date.today().isoformat()
    o = obs[obs.market.isin(alias_of.keys()) | (obs.market + "|" + obs.district.fillna("")).isin(alias_of.keys())].copy()
    o["market_id"] = [alias_of.get(m) or alias_of.get(f"{m}|{d}") for m, d in zip(o.market, o.district.fillna(""))]
    o["month"] = o.arrival_date.str[5:7]
    hist = (o[o.source == "agmarknet_archive"].groupby(["market_id", "commodity"])
            .agg(crop=("crop", "first"), first=("arrival_date", "min"), last=("arrival_date", "max"), n=("arrival_date", "size"),
                 months=("month", lambda s: sorted(set(s)))).reset_index())
    crops = (o.dropna(subset=["crop"]).groupby(["market_id", "crop"]).agg(last=("arrival_date", "max"), n=("arrival_date", "size")).reset_index())
    mc = collections.defaultdict(dict)
    for r in crops.itertuples():
        mc[r.market_id][r.crop] = [r.last, int(r.n)]
    lineage = collections.Counter((m["old_district"], m["district"]) for m in mandal_rows if m["old_district"])
    districts = [{"lgd": d["code"], "name": DISTRICT_NAME[d["code"]], "te": DISTRICT_TE[d["code"]], "short": SHORT[d["code"]], "hq": HQ[d["code"]],
                  "valid_from": "2025-12-31" if d["code"] in ("790", "791") else ("2022-04-04" if int(d["code"]) > 700 else "1956-11-01"),
                  "mandals": sum(1 for m in mandal_rows if m["district"] == d["code"]),
                  "old": {o_: n for (o_, c), n in lineage.items() if c == d["code"]}} for d in dist]
    for d in districts:
        if d["lgd"] in hq: d["lat"], d["lon"] = hq[d["lgd"]]
    districts.sort(key=lambda d: d["name"])
    mk = [{"id": m["id"], "name": m["name"], "kind": m["kind"], "district": m["district"], "mandal": m["mandal"],
           "old": sorted(m["old_districts"]), "committee": m.get("committee"), "basis": m["basis"], "confidence": m["confidence"],
           "first": m["first"], "last": m["last"]} for m in markets.values()]
    app = {"generated_at": today, "source": "LGD (districts, mandals); AP Agricultural Marketing Dept AMC list; Agmarknet market names",
           "districts": districts, "markets": [{**{k: v for k, v in m.items() if k in ("id", "name", "kind", "district", "old", "committee", "confidence", "last")},
                                                **({"lat": float(places[m["id"]]["lat"]), "lon": float(places[m["id"]]["lon"])} if places.get(m["id"], {}).get("lat") else {}),
                                                **({"te": places[m["id"]]["te"], "te_src": places[m["id"]]["te_src"]} if places.get(m["id"], {}).get("te") else {})} for m in mk],
           "committees": [{"id": c["id"], "name": c["name"], "district": c["district"], "old": c["old_district"], "yard": c["yard"]} for c in committees],
           "market_crops": mc, "aliases": alias_of,
           "district_aliases": {**CURRENT_ALIASES, "Cuddapah": "504", "Kadapa": "504", "Anantapur": "502", "Nellore": "515"}}
    check_places(app["markets"], app["districts"])
    json.dump(app, open(os.path.join(ROOT, "web", "public", "data", "master.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    full = {"generated_at": today, "districts": districts, "mandals": [[m["code"], m["name"], m["district"], m["old_district"], m["census2011"]] for m in mandal_rows],
            "district_aliases": [[a, "current", c, None] for a, c in CURRENT_ALIASES.items()] + [[a, "old13", None, o_] for a, o_ in OLD_ALIASES.items()],
            "committees": [{k: c[k] for k in ("id", "name", "town_key", "old_district", "district", "mandal", "basis", "serial", "new")} for c in committees],
            "markets": mk, "market_aliases": [[n, mid] for n, mid in alias_of.items()],
            "history": [[r.market_id, r.commodity, r.crop if isinstance(r.crop, str) else None, r.first, r.last, int(r.n), list(r.months)] for r in hist.itertuples()]}
    json.dump(full, open(os.path.join(ROOT, "web", "public", "data", "master_full.json"), "w"), ensure_ascii=False, separators=(",", ":"))

# ------------------------------------------------------------------------------------------------ SQL
def q(v):
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, (int, float)): return str(v)
    if isinstance(v, (list, tuple, set)): return "array[" + ",".join(q(x) for x in sorted(v)) + "]::text[]" if v else "'{}'::text[]"
    return "'" + str(v).replace("'", "''") + "'"

def write_sql(dist, mandal_rows, lineage, markets, alias_of, committees, obs, resolved):
    out = ["-- Generated by pipeline/master_data.py on " + datetime.date.today().isoformat() + ". Load after master_schema.sql. Re-runnable.",
           "begin;"]
    out.append("insert into public.geo_districts (lgd_code, name, name_te, short_code, hq, valid_from, source) values")
    out.append(",\n".join(f"({q(d['code'])},{q(DISTRICT_NAME[d['code']])},{q(DISTRICT_TE[d['code']])},{q(SHORT[d['code']])},{q(HQ[d['code']])},"
                          f"{q('2025-12-31' if d['code'] in ('790','791') else ('2022-04-04' if int(d['code']) > 700 else '1956-11-01'))},'LGD')" for d in dist))
    out.append("on conflict (lgd_code) do update set name = excluded.name, hq = excluded.hq, short_code = excluded.short_code;")
    out.append("insert into public.geo_mandals (lgd_code, name, district_lgd, old_district, census2011, source) values")
    out.append(",\n".join(f"({q(m['code'])},{q(m['name'])},{q(m['district'])},{q(m['old_district'])},{q(m['census2011'])},'LGD')" for m in mandal_rows))
    out.append("on conflict (lgd_code) do update set name = excluded.name, district_lgd = excluded.district_lgd, old_district = coalesce(excluded.old_district, geo_mandals.old_district);")
    al = [(a, "current", c, None) for a, c in CURRENT_ALIASES.items()] + [(a, "old13", None, o) for a, o in OLD_ALIASES.items()]
    out.append("insert into public.geo_district_aliases (alias, scheme, district_lgd, old_district, source) values")
    out.append(",\n".join(f"({q(a)},{q(s)},{q(c)},{q(o)},'Agmarknet spellings, checked against LGD')" for a, s, c, o in al))
    out.append("on conflict (alias, scheme) do nothing;")
    out.append("insert into public.market_committees (id, name, town_key, old_district, district_lgd, mandal_lgd, basis, source, list_serial, marked_new) values")
    out.append(",\n".join(f"({q(c['id'])},{q(c['name'])},{q(c['town_key'])},{q(c['old_district'])},{q(c['district'])},{q(c['mandal'])},{q(c['basis'])},"
                          f"'AP Agricultural Marketing Dept AMC list (republished copy)',{q(int(c['serial']))},{q(c['new'])})" for c in committees))
    out.append("on conflict (id) do update set district_lgd = excluded.district_lgd, mandal_lgd = excluded.mandal_lgd, basis = excluded.basis;")
    out.append("insert into public.markets (id, name, kind, district_lgd, mandal_lgd, old_districts, committee_id, mapping_basis, mapping_confidence, first_seen, last_seen, sources) values")
    out.append(",\n".join(f"({q(m['id'])},{q(m['name'])},{q(m['kind'])},{q(m['district'])},{q(m['mandal'])},{q(m['old_districts'])},{q(m.get('committee'))},"
                          f"{q(m['basis'])},{q(m['confidence'])},{q(m['first'])},{q(m['last'])},{q(['agmarknet'])})" for m in markets.values()))
    out.append("on conflict (id) do update set name = excluded.name, district_lgd = excluded.district_lgd, mandal_lgd = excluded.mandal_lgd, committee_id = excluded.committee_id,"
               " mapping_basis = excluded.mapping_basis, mapping_confidence = excluded.mapping_confidence, last_seen = greatest(markets.last_seen, excluded.last_seen);")
    out.append("insert into public.market_aliases (source, source_name, market_id) values")
    out.append(",\n".join(f"('agmarknet',{q(n)},{q(mid)})" for n, mid in alias_of.items()))
    out.append("on conflict (source, source_name) do update set market_id = excluded.market_id;")
    # archive history of commodities per market (live history is computed in the database)
    a = obs[(obs.source == "agmarknet_archive") & obs.market.isin(alias_of.keys())].copy()
    a["market_id"] = a.market.map(alias_of)
    a["month"] = a.arrival_date.str[5:7]
    g = a.groupby(["market_id", "commodity"]).agg(crop=("crop", "first"), first=("arrival_date", "min"), last=("arrival_date", "max"),
                                                  n=("arrival_date", "size"), months=("month", lambda s: sorted(set(s)))).reset_index()
    rows = [f"({q(r.market_id)},{q(r.commodity)},{q(r.crop if isinstance(r.crop, str) else None)},{q(r['first'])},{q(r['last'])},{int(r.n)},{q(list(r.months))},'agmarknet_archive')"
            for _, r in g.iterrows()]
    for i in range(0, len(rows), 2000):
        out.append("insert into public.market_commodity_history (market_id, commodity, crop, first_seen, last_seen, n_obs, months, source) values")
        out.append(",\n".join(rows[i:i + 2000]))
        out.append("on conflict (market_id, commodity, source) do update set last_seen = excluded.last_seen, n_obs = excluded.n_obs, months = excluded.months, crop = excluded.crop;")
    out.append("commit;")
    open(os.path.join(ROOT, "supabase", "master_data.sql"), "w").write("\n".join(out) + "\n")

if __name__ == "__main__":
    main()
