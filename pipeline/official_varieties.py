"""Officially released varieties produced by the Andhra Pradesh State Seeds Development Corporation (APSSDCL),
from its production list (apseeds.ap.gov.in/Website/Production.aspx, read 18 Dec 2026): code, common name,
release year, duration (days), grain type. Added to the catalogue so farmers can pick them even before a mandi reports
them by name; prices come only from mandi reports.

Run:  python pipeline/official_varieties.py  ->  supabase/catalogue_official.sql (safe to run again)
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = "APSSDCL variety list (apseeds.ap.gov.in), read 18 Dec 2026"

# crop, key, code, common name (or None), Telugu, year, duration, grain type, Agmarknet-style spellings
OFFICIAL = [
    ("Paddy", "adt37", "ADT-37", None, "ఏడీటీ 37", 1987, "105", "short bold", ["ADT-37", "ADT 37"]),
    ("Paddy", "adt39", "ADT-39", None, "ఏడీటీ 39", 1988, "120-125", "medium slender", ["ADT-39", "ADT 39"]),
    ("Paddy", "adt43", "ADT-43", None, "ఏడీటీ 43", 1988, "110-115", "medium slender", ["ADT-43", "ADT 43"]),
    ("Paddy", "jyothi", "Jyothi", None, "జ్యోతి", 1974, "110-125", "red kernel, long bold", ["Jyothi", "Jyoti"]),
    ("Paddy", "uma", "Uma", None, "ఉమ", 1998, "125-130", "red kernel, medium bold", ["Uma"]),
    ("Paddy", "nlr33892", "NLR-33892", "Parthiva", "ఎన్‌ఎల్‌ఆర్ 33892 (పార్థివ)", 2006, "150-155", "medium slender", ["NLR-33892", "NLR 33892", "Parthiva"]),
    ("Paddy", "nlr34449", "NLR-34449", "Nellore Mashuri", "ఎన్‌ఎల్‌ఆర్ 34449 (నెల్లూరు మసూరి)", 2009, "120-125", "medium slender", ["NLR-34449", "NLR 34449", "Nellore Mashuri", "Nellore Masuri"]),
    ("Paddy", "nlr30491", "NLR-30491", "Bharani", "ఎన్‌ఎల్‌ఆర్ 30491 (భరణి)", 1996, "120-125", "medium slender", ["NLR-30491", "NLR 30491", "Bharani"]),
    ("Paddy", "nlr4001", "NLR-4001", None, "ఎన్‌ఎల్‌ఆర్ 4001", None, "140-145", "medium slender", ["NLR-4001", "NLR 4001"]),
    ("Paddy", "mtu1156", "MTU-1156", "Tarangini", "ఎంటీయూ 1156 (తరంగిణి)", 2015, "115-120", "medium slender", ["MTU-1156", "MTU 1156"]),
    ("Paddy", "mtu1153", "MTU-1153", "Chandra", "ఎంటీయూ 1153 (చంద్ర)", 2015, "115-120", "medium slender", ["MTU-1153", "MTU 1153"]),
    ("Paddy", "mtu1121", "MTU-1121", "Sridhruthi", "ఎంటీయూ 1121 (శ్రీధృతి)", 2015, "120-125", "medium slender", ["MTU-1121", "MTU 1121"]),
    ("Paddy", "mtu1075", "MTU-1075", "Pushyami", "ఎంటీయూ 1075 (పుష్యమి)", 2008, "135-140", "medium slender", ["MTU-1075", "MTU 1075"]),
    ("Paddy", "mtu3626", "MTU-3626", "Prabhat", "ఎంటీయూ 3626 (ప్రభాత్)", 1978, "130-135", "coarse", ["MTU-3626", "MTU 3626"]),
    ("Paddy", "mtu1061", "MTU-1061", "Indra", "ఎంటీయూ 1061 (ఇంద్ర)", 2006, "150-155", "medium slender", ["MTU-1061", "MTU 1061"]),
    ("Paddy", "mtu1064", "MTU-1064", "Amara", "ఎంటీయూ 1064 (అమర)", 2009, "150-155", "medium slender", ["MTU-1064", "MTU 1064"]),
    ("Paddy", "mtu7029", "MTU-7029", "Swarna", None, 1982, "155-160", "medium slender", []),
    ("Paddy", "mtu1001", "MTU-1001", "Vijetha", None, 1995, "130-135", "medium bold", []),
    ("Paddy", "mtu1010", "MTU-1010", "Cottondora Sannalu", None, 1999, "115-120", "long slender", []),
    ("Paddy", "bpt5204", "BPT-5204", "Samba Mashuri", None, 1986, "135-140", "medium slender", []),
    ("Paddy", "bpt3291", "BPT-3291", "Sona Mashuri", "బీపీటీ 3291 (సోనా మసూరి)", 1982, "140-145", "long slender", ["BPT-3291", "BPT 3291"]),
    ("Paddy", "rnr15048", "RNR-15048", "Telangana Sona", "ఆర్‌ఎన్‌ఆర్ 15048 (తెలంగాణ సోనా)", 2015, "120-125", "short slender", ["RNR-15048", "RNR 15048", "Telangana Sona"]),
    ("Paddy", "rgl2537", "RGL-2537", "Srikakulam Sannalu", "ఆర్‌జీఎల్ 2537 (శ్రీకాకుళం సన్నాలు)", 1996, "160-165", "long slender", ["RGL-2537", "RGL 2537"]),
    ("Paddy", "cr1009", "CR-1009", "Savithri", "సీఆర్ 1009 (సావిత్రి)", 1982, "150-160", "short bold", ["CR-1009", "CR 1009", "Savithri"]),
    ("Red Gram", "lrg52", "LRG-52", "Amaravathi", "ఎల్‌ఆర్‌జీ 52 (అమరావతి)", 2015, "165-170", None, ["LRG-52", "LRG 52"]),
    ("Red Gram", "lrg41", "LRG-41", None, "ఎల్‌ఆర్‌జీ 41", 2007, "160-165", None, ["LRG-41", "LRG 41"]),
    ("Red Gram", "icph2740", "ICPH-2740", "hybrid", "ఐసీపీహెచ్ 2740 (హైబ్రిడ్)", 2015, "180-185", None, ["ICPH-2740", "ICPH 2740"]),
    ("Green Gram", "ipm2-14", "IPM-2-14", "Shreya", "ఐపీఎం 2-14 (శ్రేయ)", 2010, "60-65", None, ["IPM-2-14", "IPM 2-14"]),
    ("Black Gram", "pu31", "PU-31", None, "పీయూ 31", 2005, "70-75", None, ["PU-31", "PU 31"]),
    ("Black Gram", "lbg752", "LBG-752", None, "ఎల్‌బీజీ 752", 2009, "75-80", None, ["LBG-752", "LBG 752"]),
    ("Black Gram", "tbg104", "TBG-104", None, "టీబీజీ 104", 2016, "75-80", None, ["TBG-104", "TBG 104"]),
    ("Black Gram", "ipu2-43", "IPU-2-43", None, "ఐపీయూ 2-43", 2008, "80", None, ["IPU-2-43", "IPU 2-43"]),
    ("Bengal Gram", "jg11", "JG-11", "desi", "జేజీ 11 (దేశీ)", 1999, "95-100", None, ["JG-11", "JG 11"]),
    ("Bengal Gram", "nbeg49", "NBEG-49", "desi", "ఎన్‌బీఈజీ 49 (దేశీ)", 2017, "90-105", None, ["NBEG-49", "NBEG 49"]),
    ("Bengal Gram", "pkvk2", "PKVK-2", "kabuli", "పీకేవీకే 2 (కాబూలీ)", 2000, "120-125", None, ["PKVK-2", "PKVK 2"]),
    ("Bengal Gram", "nbeg119", "NBEG-119", "kabuli", "ఎన్‌బీఈజీ 119 (కాబూలీ)", 2016, "90-95", None, ["NBEG-119", "NBEG 119"]),
    ("Groundnut", "k6", "K-6", None, "కే 6", 2005, "105-110", None, ["K-6", "K 6", "Kadiri 6"]),
    ("Groundnut", "narayani", "Narayani", None, "నారాయణి", 2002, "100", None, ["Narayani"]),
    ("Foxtail Millet", "sia3156", "SiA-3156", None, "ఎస్‌ఐఏ 3156", 2012, "85-90", None, ["SIA 3156", "SiA-3156"]),
    ("Ragi", "vr847", "VR-847", None, "వీఆర్ 847", 2009, "75-80", None, ["VR 847", "VR-847"]),
    ("Millets", "gpubt6", "GPUBT-6", "browntop millet (andu korralu)", "జీపీయూబీటీ 6 (అండు కొర్రలు)", None, "75-80", None, ["GPUBT 6"]),
    ("Millets", "olm203", "OLM-203", "little millet (samalu)", "ఓఎల్‌ఎం 203 (సామలు)", 2016, "80-85", None, ["OLM 203", "OLM-203"]),
    ("Millets", "co2-udalu", "CO-2", "barnyard millet (udalu)", "కో 2 (ఊదలు)", 2009, "25-30", None, ["CO 2 (Udalu)"]),
]


def q(s):
    return "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"


def sql():
    out = [f"-- {SRC}\n-- New varieties are added; varieties already in the catalogue get their code, year, duration and grain type."]
    for crop, key, code, name, te, year, dur, grain, aliases in OFFICIAL:
        en = f"{code} ({name})" if name else code
        notes = f"duration {dur} days" if dur else None
        if te is None:          # already curated: only add the official facts
            out.append(f"update public.crop_varieties set variety_code = {q(code)}, release_year = {year or 'NULL'}, grain_type = {q(grain)}, "
                       f"notes = {q(notes)}, developed_by = coalesce(developed_by, {q('released variety (APSSDCL list)')}) "
                       f"where crop = {q(crop)} and key = {q(key)};")
            continue
        arr = "array[" + ",".join(q(a) for a in aliases) + "]::text[]"
        out.append(
            "insert into public.crop_varieties (crop, key, name_en, name_te, aliases, sort, status, source, variety_code, release_year, grain_type, notes) "
            f"values ({q(crop)}, {q(key)}, {q(en)}, {q(te)}, {arr}, 50, 'curated', {q(SRC)}, {q(code)}, {year or 'NULL'}, {q(grain)}, {q(notes)}) "
            "on conflict (crop, key) do update set variety_code = excluded.variety_code, release_year = excluded.release_year, "
            "grain_type = excluded.grain_type, notes = excluded.notes, source = excluded.source, "
            "aliases = (select array(select distinct unnest(public.crop_varieties.aliases || excluded.aliases)));")
    # a name mandis already reported (added earlier as a "reported" variety) that is one of these spellings is merged
    out.append("update public.crop_varieties r set active = false, notes = 'merged into ' || o.key "
               "from public.crop_varieties o where o.source = " + q(SRC) + " and r.crop = o.crop and r.key <> o.key "
               "and r.status in ('reported', 'discovered') and r.active "
               "and exists (select 1 from unnest(r.aliases) a, unnest(o.aliases) b where lower(a) = lower(b));")
    # Paddy (Fine) uses the same variety list as Paddy
    out.append("insert into public.crop_varieties (crop, key, name_en, name_te, aliases, sort, status, source, variety_code, release_year, grain_type, notes) "
               "select 'Paddy (Fine)', key, name_en, name_te, aliases, sort, status, source, variety_code, release_year, grain_type, notes "
               f"from public.crop_varieties where crop = 'Paddy' and source = {q(SRC)} on conflict (crop, key) do nothing;")
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    (ROOT / "supabase" / "catalogue_official.sql").write_text(sql())
    print(len(OFFICIAL), "official varieties")
