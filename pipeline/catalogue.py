"""Commodity and variety catalogue, built from what Andhra Pradesh mandis have actually reported (Agmarknet 2001-2026)
plus the hand-checked variety list (varieties.py).

Three things are kept apart (a variety is never hidden for lack of model data):
  * catalogue    - the commodity / variety exists and can be searched and chosen;
  * price        - a mandi reported it (today, or the last date it was reported);
  * forecast     - enough weekly history to test a model (separately decided by build_models.py).

Run:  python pipeline/catalogue.py   ->  supabase/catalogue.sql (tables + data, safe to run again)
                                         web/src/lib/varietyCatalog.json is unchanged (curated list only)
"""
import json
import re
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from produce import PRODUCE, COMMODITY_TO_CROP, key  # noqa: E402
import varieties as VAR  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "andhra_all_years_raw.parquet"

# processing stage: processed product -> the raw commodity it comes from (kept as separate commodities and prices)
RAW_OF = {
    "Rice": "Paddy", "Groundnut Kernels": "Groundnut", "Groundnut Split": "Groundnut", "Copra": "Coconut",
    "Dry Ginger": "Green Ginger", "Dry Chillies": "Green Chilli", "Turmeric": "Raw Turmeric", "Cashew Kernel": "Cashew",
    "Green Gram Dal": "Green Gram", "Bengal Gram Dal": "Bengal Gram", "Black Gram Dal": "Black Gram", "Red Gram Dal": "Red Gram",
    "Masur Dal": "Lentil", "Cotton Lint": "Cotton", "Dry Grapes": "Grapes", "Jaggery": None,
}
PROCESSED = set(RAW_OF) | {"Moth Dal"}

# botanical names (genus species) for the plant each commodity comes from
SCI = {
    "Paddy": "Oryza sativa", "Paddy (Fine)": "Oryza sativa", "Rice": "Oryza sativa", "Maize": "Zea mays",
    "Jowar": "Sorghum bicolor", "Ragi": "Eleusine coracana", "Bajra": "Pennisetum glaucum", "Foxtail Millet": "Setaria italica",
    "Millets": "(several species)", "Leafy Vegetables": "(several species)", "Wheat": "Triticum aestivum", "Barley": "Hordeum vulgare",
    "Bengal Gram": "Cicer arietinum", "Bengal Gram Dal": "Cicer arietinum", "Kabuli Chana": "Cicer arietinum",
    "Black Gram": "Vigna mungo", "Black Gram Dal": "Vigna mungo", "Red Gram": "Cajanus cajan", "Red Gram Dal": "Cajanus cajan",
    "Green Gram": "Vigna radiata", "Green Gram Dal": "Vigna radiata", "Horse Gram": "Macrotyloma uniflorum",
    "Cowpea": "Vigna unguiculata", "Cowpea Pods": "Vigna unguiculata", "Soyabean": "Glycine max", "Lentil": "Lens culinaris",
    "Masur Dal": "Lens culinaris", "Moth Dal": "Vigna aconitifolia", "Field Pea": "Pisum sativum", "Green Peas": "Pisum sativum",
    "Guar Seed": "Cyamopsis tetragonoloba", "Cluster Beans": "Cyamopsis tetragonoloba",
    "Groundnut": "Arachis hypogaea", "Groundnut Kernels": "Arachis hypogaea", "Groundnut Pods": "Arachis hypogaea",
    "Groundnut Split": "Arachis hypogaea", "Sunflower": "Helianthus annuus", "Sunflower Seed": "Helianthus annuus",
    "Castor Seed": "Ricinus communis", "Sesame": "Sesamum indicum", "Mustard": "Brassica juncea",
    "Indian Colza": "Brassica rapa", "Taramira": "Eruca vesicaria", "Niger Seed": "Guizotia abyssinica",
    "Safflower": "Carthamus tinctorius", "Linseed": "Linum usitatissimum",
    "Cotton": "Gossypium spp.", "Cotton Seed": "Gossypium spp.", "Cotton Lint": "Gossypium spp.", "Jute": "Corchorus spp.",
    "Jute Seed": "Corchorus spp.", "Sunhemp": "Crotalaria juncea", "Tobacco": "Nicotiana tabacum",
    "Turmeric": "Curcuma longa", "Raw Turmeric": "Curcuma longa", "Dry Chillies": "Capsicum annuum", "Red Chilli": "Capsicum annuum",
    "Green Chilli": "Capsicum annuum", "Capsicum": "Capsicum annuum", "Ajwain": "Trachyspermum ammi",
    "Coriander Seed": "Coriandrum sativum", "Coriander Leaves": "Coriandrum sativum", "Cumin": "Cuminum cyminum",
    "Fenugreek Seed": "Trigonella foenum-graecum", "Fenugreek Leaves": "Trigonella foenum-graecum", "Dill Seed": "Anethum graveolens",
    "Garlic": "Allium sativum", "Dry Ginger": "Zingiber officinale", "Green Ginger": "Zingiber officinale",
    "Tamarind": "Tamarindus indica", "Tamarind Seed": "Tamarindus indica", "Nutmeg": "Myristica fragrans", "Mace": "Myristica fragrans",
    "Jaggery": "Saccharum officinarum",
    "Cashew": "Anacardium occidentale", "Cashew Kernel": "Anacardium occidentale", "Coconut": "Cocos nucifera",
    "Tender Coconut": "Cocos nucifera", "Copra": "Cocos nucifera", "Arecanut": "Areca catechu", "Coffee": "Coffea spp.",
    "Cocoa": "Theobroma cacao", "Betel Leaves": "Piper betle",
    "Onion": "Allium cepa", "Spring Onion": "Allium cepa", "Potato": "Solanum tuberosum", "Elephant Yam": "Amorphophallus paeoniifolius",
    "Sweet Potato": "Ipomoea batatas", "Colocasia": "Colocasia esculenta", "Tapioca": "Manihot esculenta",
    "Tomato": "Solanum lycopersicum", "Brinjal": "Solanum melongena", "Cabbage": "Brassica oleracea", "Cauliflower": "Brassica oleracea",
    "Ridge Gourd": "Luffa acutangula", "Bitter Gourd": "Momordica charantia", "Bottle Gourd": "Lagenaria siceraria",
    "Snake Gourd": "Trichosanthes cucumerina", "Ivy Gourd": "Coccinia grandis", "Pointed Gourd": "Trichosanthes dioica",
    "Cucumber": "Cucumis sativus", "Long Melon": "Cucumis melo var. flexuosus", "Pumpkin": "Cucurbita spp.",
    "Tinda": "Praecitrullus fistulosus", "Chow Chow": "Sechium edule", "Bhindi": "Abelmoschus esculentus", "Carrot": "Daucus carota",
    "Beetroot": "Beta vulgaris", "Radish": "Raphanus sativus", "Beans": "Phaseolus vulgaris", "Indian Beans": "Lablab purpureus",
    "Drumstick": "Moringa oleifera", "Raw Banana": "Musa spp.", "Banana": "Musa spp.", "Mango": "Mangifera indica",
    "Papaya": "Carica papaya", "Sweet Lime": "Citrus limetta", "Orange": "Citrus reticulata", "Kinnow": "Citrus reticulata",
    "Lemon": "Citrus limon", "Lime": "Citrus aurantiifolia", "Galgal": "Citrus pseudolimon", "Guava": "Psidium guajava",
    "Sapota": "Manilkara zapota", "Custard Apple": "Annona squamosa", "Jack Fruit": "Artocarpus heterophyllus",
    "Pineapple": "Ananas comosus", "Watermelon": "Citrullus lanatus", "Muskmelon": "Cucumis melo", "Grapes": "Vitis vinifera",
    "Dry Grapes": "Vitis vinifera", "Pomegranate": "Punica granatum", "Apple": "Malus domestica", "Pear": "Pyrus spp.",
    "Fig": "Ficus carica", "Amla": "Phyllanthus emblica", "Marigold": "Tagetes spp.", "Kanakambaram": "Crossandra infundibuliformis",
    "Kakada": "Jasminum multiflorum", "Aster": "Callistephus chinensis", "Isabgol": "Plantago ovata",
    "Myrobalan": "Terminalia chebula", "Neem Seed": "Azadirachta indica", "Soapnut": "Sapindus spp.", "Mahua": "Madhuca longifolia",
}

# units a commodity can sensibly be priced in (the app's conversion rules in web/src/lib/units.ts decide the details)
def units_for(crop, group):
    if crop in ("Coconut", "Tender Coconut"):
        return ["piece", "hundred", "thousand"]
    if group in ("Vegetable", "Fruit", "Bulb and tuber", "Flower") and crop not in ("Dry Grapes",):
        return ["kg", "quintal", "crate", "box", "bag"]
    return ["kg", "quintal", "tonne", "bag"]


# ----------------------------------------------------------------- varieties
UNNAMED = set(VAR.UNNAMED)
norm = lambda s: re.sub(r"\s+", " ", str(s).lower()).strip()                       # same as the app (varieties.ts)
loose = lambda s: re.sub(r"[^a-z0-9]", "", re.sub(r"\bno\.?\s*", "", str(s).lower()))  # for suggesting aliases


def variety_key(crop, raw, defs):
    r = norm(raw)
    if not r or r in UNNAMED or r == norm(crop):
        return "unnamed"
    for d in defs:
        if any(norm(a) == r for a in d["aliases"]):
            return d["key"]
    if r == norm(crop.split(" ")[0]) or r.startswith(norm(crop) + " "):
        return "unnamed"
    return None


def slug(s):
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", s.lower())).strip("-") or "v"


def build():
    r = pd.read_parquet(RAW)
    r["crop"] = r["Commodity"].map(lambda c: COMMODITY_TO_CROP.get(key(c)))
    r = r[r["crop"].notna() & (r["Modal_Price"] > 0)].copy()
    r["Variety"] = r["Variety"].fillna("").astype(str).str.strip()
    r["date"] = pd.to_datetime(r["Arrival_Date"])
    r["week"] = r["date"].dt.to_period("W").dt.start_time

    curated = {c: [{"key": k, "aliases": a} for k, en, te, a in items] for c, items in VAR.V.items()}
    # 1. every (crop, variety name) reported, matched to the curated list, else a new "reported" variety
    names = r.groupby(["crop", "Variety"]).agg(n=("Modal_Price", "size"), first=("date", "min"), last=("date", "max"),
                                                 weeks=("week", "nunique")).reset_index()
    since18 = r[r["date"] >= "2018-01-01"].groupby(["crop", "Variety"])["week"].nunique()
    names["weeks_since_2018"] = [int(since18.get((c, v), 0)) for c, v in zip(names["crop"], names["Variety"])]
    new_rows, alias_add, keymap = [], {}, {}
    for crop, grp in names.groupby("crop"):
        defs = curated.get(crop, [])
        used = {d["key"] for d in defs}
        for v in grp.sort_values("n", ascending=False)["Variety"]:
            k = variety_key(crop, v, defs)
            if k is None:
                # spelling of a curated variety? (e.g. "MTU1010" vs "MTU 1010")
                hit = next((d["key"] for d in defs if any(loose(a) == loose(v) for a in d["aliases"]) and loose(v)), None)
                if hit:
                    alias_add.setdefault((crop, hit), []).append(v)
                    k = hit
                else:
                    k = slug(v)
                    if k in used:
                        k = k + "-" + slug(crop)[:6]
                    used.add(k)
                    new_rows.append({"crop": crop, "key": k, "name_en": v, "name_te": v, "aliases": [v]})
            keymap[(crop, v)] = k
    names["key"] = [keymap[(c, v)] for c, v in zip(names["crop"], names["Variety"])]

    # 2. archive coverage per (crop, variety name, district, market): observations, first/last date, last price
    last = r.sort_values("date").groupby(["crop", "Variety", "District", "Market"]).tail(1).set_index(["crop", "Variety", "District", "Market"])
    arch = r.groupby(["crop", "Variety", "District", "Market"]).agg(n=("Modal_Price", "size"), first=("date", "min"),
                                                                    last=("date", "max"), weeks=("week", "nunique")).reset_index()
    arch["last_modal"] = [float(last.loc[(a, b, c, d), "Modal_Price"]) for a, b, c, d in zip(arch["crop"], arch["Variety"], arch["District"], arch["Market"])]
    return names, arch, new_rows, alias_add


def q(s):
    return "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"


def sql(names, arch, new_rows, alias_add):
    out = [open(ROOT / "supabase" / "catalogue_schema.sql").read()]
    # commodities
    vals = []
    for crop, (te, group, perish, icon, agm) in PRODUCE.items():
        stage = "processed" if crop in PROCESSED else "raw"
        units = units_for(crop, group)
        vals.append(f"({q(crop)},{q(te)},{q(group)},{q(SCI.get(crop))},{q(stage)},{q(RAW_OF.get(crop))},"
                    f"array[{','.join(q(u) for u in units)}]::text[],array[{','.join(q(a) for a in agm)}]::text[],{q(icon)},{str(perish).lower()})")
    out.append("insert into public.catalogue_commodities (crop, name_te, category, scientific_name, stage, raw_of, units, agmarknet_names, icon, perishable) values\n"
               + ",\n".join(vals) + "\non conflict (crop) do update set name_te = excluded.name_te, category = excluded.category, "
               "scientific_name = excluded.scientific_name, stage = excluded.stage, raw_of = excluded.raw_of, units = excluded.units, "
               "agmarknet_names = excluded.agmarknet_names, icon = excluded.icon, perishable = excluded.perishable;")
    # commodity names -> crop (so new commodities are tagged when they arrive)
    cn = [f"({q(key(a))},{q(crop)})" for crop, v in PRODUCE.items() for a in v[4]]
    out.append("insert into public.crop_names (name_key, crop) values\n" + ",\n".join(cn) + "\non conflict (name_key) do update set crop = excluded.crop;")
    # varieties reported by mandis but not in the curated list: added, visible, marked for review
    if new_rows:
        vv = [f"({q(x['crop'])},{q(x['key'])},{q(x['name_en'])},{q(x['name_te'])},array[{q(x['aliases'][0])}]::text[],500,'reported','Agmarknet (Andhra mandis)',true)"
              for x in new_rows]
        out.append("insert into public.crop_varieties (crop, key, name_en, name_te, aliases, sort, status, source, needs_review) values\n"
                   + ",\n".join(vv) + "\non conflict (crop, key) do nothing;")
    for (crop, k), al in alias_add.items():
        out.append(f"update public.crop_varieties set aliases = (select array(select distinct unnest(aliases || array[{','.join(q(a) for a in al)}]::text[]))) where crop = {q(crop)} and key = {q(k)};")
    # archive coverage
    out.append("delete from public.variety_archive where true;")
    rows = [f"({q(a)},{q(b)},{q(c)},{q(d)},{n},'{f.date()}','{l.date()}',{w},{lm})"
            for a, b, c, d, n, f, l, w, lm in arch[["crop", "Variety", "District", "Market", "n", "first", "last", "weeks", "last_modal"]].itertuples(index=False)]
    for i in range(0, len(rows), 2000):
        out.append("insert into public.variety_archive (crop, variety, district, market, n_obs, first_date, last_date, n_weeks, last_modal) values\n"
                   + ",\n".join(rows[i:i + 2000]) + ";")
    out.append("delete from public.variety_archive_weeks where true;")
    rows = [f"({q(a)},{q(b)},{w},{s18},'{f.date()}','{l.date()}',{n})"
            for a, b, w, s18, f, l, n in names[["crop", "Variety", "weeks", "weeks_since_2018", "first", "last", "n"]].itertuples(index=False)]
    out.append("insert into public.variety_archive_weeks (crop, variety, n_weeks, weeks_since_2018, first_date, last_date, n_obs) values\n"
               + ",\n".join(rows) + ";")
    from build_models import NEW_TO_OLD
    dm = [f"({q(k)},{q(v)})" for k, v in NEW_TO_OLD.items()] + [f"({q(key(v))},{q(v)})" for v in set(NEW_TO_OLD.values())]
    out.append("insert into public.district_map (name_key, district) values\n" + ",\n".join(sorted(set(dm))) + "\non conflict (name_key) do update set district = excluded.district;")
    out.append("select private.refresh_coverage();\nselect private.recover_gaps();")
    return "\n\n".join(out) + "\n"


if __name__ == "__main__":
    names, arch, new_rows, alias_add = build()
    (ROOT / "supabase" / "catalogue.sql").write_text(sql(names, arch, new_rows, alias_add))
    print(f"commodities {len(PRODUCE)}, reported variety names {len(names)}, new varieties {len(new_rows)}, "
          f"alias additions {sum(len(v) for v in alias_add.values())}, archive rows {len(arch)}")
