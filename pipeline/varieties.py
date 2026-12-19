"""Crop varieties: one entry per crop and variety, with the English and Telugu names farmers use and the spellings
the mandis report (Agmarknet's "variety" field) that mean the same variety.

The app shows a price only for varieties that mandis in Andhra Pradesh actually reported in the last 30 days; a
variety listed here without recent reports is shown as "no recent mandi price", never with an invented price.
Varieties are merged only when the names clearly mean the same variety (e.g. "1001" and "MTU-1001"); nicknames are
added only where they are well established (MTU 1001 = Vijetha, MTU 1010 = Cottondora Sannalu, BPT 5204 = Samba
Masuri, MTU 7029 = Swarna, Banganapalli = Safeda).

Run:  python pipeline/varieties.py   ->  supabase/crop_varieties.sql  and  web/src/lib/varietyCatalog.json
To add a variety later: add a row in Supabase (table crop_varieties), or here and run this file again.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# names a mandi uses when it does not say the variety (besides the crop's own name)
UNNAMED = {"other", "others", "general"}

# crop -> [(key, English, Telugu, [mandi spellings], has_note)]; the order is the order of the list in the app
V = {
    "Paddy": [
        # "B P T" / "BPT" alone is a trade label of the Bapatla series: usually BPT 5204 in Andhra, but the label does not
        # say 5204, so it is its own entry (reviewed 19 Dec 2026); only "BPT 5204" and Samba Masuri spellings are BPT 5204
        ("bpt5204", "BPT 5204 (Samba Masuri)", "బీపీటీ 5204 (సాంబ మసూరి)", ["BPT 5204", "BPT-5204", "Samba Masuri"]),
        ("bpt", "BPT (number not stated)", "బీపీటీ (సంఖ్య చెప్పలేదు)", ["B P T", "BPT"]),
        ("sona-masuri", "Sona Masuri", "సోనా మసూరి", ["Sona", "Sona Mahsuri", "Sona Masuri", "Sona Masuri (OLD)", "Sona Mansoori Non Basmati"]),
        ("mtu1001", "MTU 1001 (Vijetha)", "ఎంటీయూ 1001 (విజేత)", ["1001", "MTU-1001", "MTU 1001"]),
        ("mtu1010", "MTU 1010 (Cottondora Sannalu)", "ఎంటీయూ 1010 (కాటన్‌దొర సన్నాలు)", ["MTU-1010", "MTU 1010", "1010"]),
        ("mtu7029", "MTU 7029 (Swarna)", "ఎంటీయూ 7029 (స్వర్ణ)", ["MTU-7029", "MTU 7029", "Swarna", "7029"]),
        ("mtu2077", "MTU 2077", "ఎంటీయూ 2077", ["MTU-2077", "MTU 2077", "2077"]),
        ("1121", "1121", "1121 రకం", ["1121"]),
        ("2716", "2716", "2716 రకం", ["NO. 2716", "2716"]),
        ("2067", "2067", "2067 రకం", ["NO. 2067", "2067"]),
        ("5001", "5001", "5001 రకం", ["5001"]),
        ("nellore-sanna", "Nellore Sannalu", "నెల్లూరు సన్నాలు", ["Nellore Sanna", "Nellore Sannalu"]),
        ("molagolukulu", "Molagolukulu", "మొలగొలుకులు", ["Molagolukulu (New)", "Molagolukulu"]),
        ("sannalu", "Sannalu (fine)", "సన్నాలు", ["Sannalu", "Paddy Fine", "Fine"]),
        ("masuri", "Masuri", "మసూరి", ["Masuri"]),
        ("ratna", "Ratna", "రత్న", ["Ratna"]),
        ("bt", "B. T.", "బి. టి.", ["B. T.", "B.T."]),
        ("ir64", "IR 64", "ఐఆర్ 64", ["I.R. 64", "I.R.-64", "IR 64", "IR-64"]),
        ("adt36", "ADT 36", "ఏడీటీ 36", ["ADT 36"]),
        ("py01", "PY 01", "పీవై 01", ["PY. 01"]),
        ("medium", "Medium grain", "మధ్యస్థ గింజ", ["Paddy Medium", "Medium"]),
        ("coarse", "Coarse (dodlu)", "దొడ్డు రకం", ["Paddy Coarse", "Coarse"]),
        ("common", "Common", "సాధారణ రకం", ["Common"]),
    ],
    "Rice": [
        ("bpt5204", "BPT 5204 (Samba Masuri)", "బీపీటీ 5204 (సాంబ మసూరి)", ["BPT 5204", "BPT-5204", "Samba Masuri", "Samba Mahsuri"]),
        ("bpt", "BPT (number not stated)", "బీపీటీ (సంఖ్య చెప్పలేదు)", ["B P T", "BPT"]),
        ("sona-masuri", "Sona Masuri", "సోనా మసూరి", ["Sona", "Sona Mahsuri", "Sona Masuri"]),
        ("boiled", "Boiled rice", "ఉప్పుడు బియ్యం", ["Boiled Rice"]),
        ("common", "Common", "సాధారణ రకం", ["Common", "Fine"]),
        ("adt39", "ADT 39", "ఏడీటీ 39", ["ADT 39"]),
    ],
    "Dry Chillies": [
        ("guntur", "Guntur", "గుంటూరు", ["Guntur"]),
        ("teja", "Teja", "తేజ", ["Teja", "Teja (S17)", "S17"]),
        ("334", "334 (Sannam)", "334 (సన్నం)", ["334", "Sannam 334"]),
        ("341", "341", "341 రకం", ["341"]),
        ("byadgi", "Byadgi", "బ్యాడగి", ["Byadgi", "Byadagi"]),
        ("red-top", "Red Top", "రెడ్ టాప్", ["Red Top"]),
        ("red-new", "Red (new crop)", "ఎర్ర (కొత్త పంట)", ["Red New"]),
        ("red", "Red", "ఎర్ర మిర్చి", ["Red"]),
        ("first-sort", "1st sort", "మొదటి రకం", ["1st Sort"]),
        ("white", "White (discoloured)", "తెల్ల కాయ (తాలు)", ["White"]),
        ("hybrid", "Hybrid", "హైబ్రిడ్", ["Hybrid"]),
        ("local", "Local", "నాటు", ["Local"]),
    ],
    "Red Chilli": [
        ("red", "Red", "ఎర్ర మిర్చి", ["Red"]),
        ("dry", "Dry", "ఎండు", ["Dry"]),
    ],
    "Cotton": [
        ("bramha", "Bramha", "బ్రహ్మ", ["Bramha", "Brahma"]),
        ("bunny", "Bunny", "బన్నీ", ["Bunny"]),
        ("desi", "Desi", "దేశీ", ["Desi"]),
        ("unginned", "Kapas (unginned)", "గింజ పత్తి (కపాస్)", ["Cotton (Unginned)", "Kapas"]),
        ("170-c2", "170-C2 (ginned)", "170-C2 (దూది)", ["170-C2  (Ginned)", "170-C2 (Ginned)"]),
        ("mungari", "Mungari (ginned)", "మున్గారి (దూది)", ["Mungari  (Ginned)", "Mungari (Ginned)"]),
        ("mcu5", "MCU 5", "ఎంసీయూ 5", ["MCU 5"]),
        ("local", "Local", "నాటు", ["Local"]),
    ],
    "Banana": [
        ("chakkarakeli-red", "Chakkarakeli (red)", "ఎర్ర చక్కెరకేళి", ["Chakkarakeli(Red)", "Chakkarakeli (Red)"]),
        ("chakkarakeli-white", "Chakkarakeli (white)", "తెల్ల చక్కెరకేళి", ["Chakkarakeli(White)", "Chakkarakeli (White)"]),
        ("amruthapani", "Amruthapani", "అమృతపాణి", ["Amruthapani"]),
        ("karpura", "Karpura", "కర్పూర", ["Karpura"]),
        ("bhushavali", "Bhushavali (green)", "భూషావళి (పచ్చ)", ["Bhushavali(Pacha)", "Bhushavali (Pacha)"]),
        ("bontha", "Desi (Bontha)", "బొంత అరటి", ["Desi(Bontha)", "Desi (Bontha)"]),
        ("ripe", "Ripe (mixed)", "పండిన అరటి", ["Banana - Ripe"]),
        ("medium", "Medium", "మధ్యస్థ", ["Medium"]),
    ],
    "Mango": [
        ("banganapalli", "Banganapalli (Safeda)", "బంగినపల్లి", ["Banganapalli", "Benishan", "Safeda"]),
        ("totapuri", "Totapuri", "తోతాపురి", ["Totapuri", "Totapari"]),
        ("neelam", "Neelam", "నీలం", ["Neelam"]),
        ("raspuri", "Raspuri", "రసపురి", ["Raspuri"]),
        ("badami", "Badami", "బాదామి", ["Badami"]),
        ("cheruku-rasalu", "Cheruku Rasalu", "చెరుకు రసాలు", ["Cheruku Rasalu", "Rasalu"]),
    ],
    "Jaggery": [
        ("anakapalli", "Anakapalli", "అనకాపల్లి బెల్లం", ["Anakapalli"]),
        ("no1", "No. 1 (best)", "నంబర్ 1 రకం", ["NO 1", "No 1"]),
        ("no2", "No. 2", "నంబర్ 2 రకం", ["NO 2", "No 2"]),
        ("no3", "No. 3", "నంబర్ 3 రకం", ["NO 3", "No 3"]),
        ("black", "Black", "నల్ల బెల్లం", ["Black"]),
    ],
    "Groundnut": [
        ("local", "Local", "నాటు", ["Local"]),
        ("big", "Big pods (with shell)", "పెద్ద కాయ (పొట్టుతో)", ["Big (With Shell)"]),
        ("bold-kernel", "Bold kernel", "లావు గింజ", ["Bold Kernel", "Bold"]),
        ("balli", "Balli / Habbu", "బల్లి", ["Balli/Habbu"]),
        ("faq", "FAQ (average quality)", "సగటు నాణ్యత (FAQ)", ["F.A.Q", "FAQ"]),
        ("k6", "Kadiri 6 (K-6)", "కదిరి 6 (కే-6)", ["K-6", "Kadiri 6", "K6"]),
        ("m13", "M-13", "ఎం-13", ["M-13"]),
    ],
    "Maize": [
        ("hybrid", "Hybrid", "హైబ్రిడ్", ["Hybrid"]),
        ("local", "Local", "నాటు", ["Local"]),
        ("hybrid-local", "Hybrid / local mixed", "హైబ్రిడ్ / నాటు", ["Hybrid/Local"]),
        ("deshi-white", "Deshi white", "దేశీ తెల్ల", ["Deshi White"]),
        ("deshi-red", "Deshi red", "దేశీ ఎర్ర", ["Deshi Red"]),
        ("fine", "Fine", "నాణ్యమైన", ["Fine"]),
        ("medium", "Medium", "మధ్యస్థ", ["Medium"]),
        ("feed", "Red (cattle feed)", "ఎర్ర (పశుగ్రాసం)", ["Hybrid Red (Cattle Feed)"]),
    ],
    "Bengal Gram": [
        ("gulabi", "Gulabi", "గులాబి శనగ", ["Gulabi"]),
        ("desi", "Desi (whole)", "దేశీ శనగ", ["Desi (Whole)"]),
        ("jawari", "Jawari / local", "జవారి / నాటు", ["Jawari/Local"]),
        ("kabuli", "Kabuli", "కాబూలీ శనగ", ["Kabuli", "Kabuli Chana"]),
        ("average", "Average (whole)", "సగటు నాణ్యత", ["Average (Whole)", "Good (whole)"]),
        ("split", "Split (dal)", "శనగ పప్పు", ["Bengal Gram (Split)"]),
    ],
    "Black Gram": [
        ("whole", "Whole", "గుండు మినుములు", ["Black Gram (Whole)"]),
        ("local", "Local", "నాటు", ["Local"]),
        ("desi", "Desi", "దేశీ", ["Desi"]),
    ],
    "Green Gram": [
        ("green-whole", "Green (whole)", "పచ్చ పెసలు", ["Green (Whole)"]),
        ("local-whole", "Local (whole)", "నాటు పెసలు", ["Local (Whole)", "Local"]),
        ("hybrid", "Hybrid", "హైబ్రిడ్", ["Hybrid"]),
    ],
    "Red Gram": [
        ("local", "Local", "నాటు కందులు", ["Local"]),
        ("whole", "Whole (arhar)", "గుండు కందులు", ["Arhar (Whole)", "(Whole)", "F.A.Q. (Whole)", "Desi(Whole)"]),
        ("hybrid", "Hybrid", "హైబ్రిడ్", ["Hybrid"]),
    ],
    "Turmeric": [
        ("finger", "Finger", "కొమ్ము పసుపు", ["Finger"]),
        ("bulb", "Bulb", "దుంప పసుపు", ["Bulb"]),
        ("local", "Local", "నాటు", ["Local"]),
    ],
    "Cashew": [
        ("raw", "Raw nuts (local)", "పచ్చి జీడి గింజలు", ["Local(Raw)", "Local (Raw)"]),
        ("w320", "Kernels W320", "జీడిపప్పు W320", ["320 Counts"]),
        ("local", "Local", "నాటు", ["Local"]),
    ],
    "Tamarind": [
        ("karpuli-fine", "Karpuli fine (cold-stored)", "కర్పూలి ఫైన్ (ఏసీ)", ["Karpuli A/c Fine"]),
        ("fine", "Fine (not cold-stored)", "ఫైన్ (నాన్ ఏసీ)", ["Non A/c Fine"]),
        ("flower-ac", "Flower (cold-stored)", "పువ్వు (ఏసీ)", ["Flower A/c"]),
        ("flower", "Flower (not cold-stored)", "పువ్వు (నాన్ ఏసీ)", ["Non A/c Flower"]),
        ("with-seed", "With seed", "గింజతో", ["With Seed 1Variety", "With Seed 2Variety"]),
        ("seedless", "Seedless", "గింజ లేని", ["Seedless 1Variety"]),
    ],
    "Jowar": [
        ("white", "White", "తెల్ల జొన్న", ["Jowar ( White)", "Jowar (White)", "White"]),
        ("hybrid", "Hybrid", "హైబ్రిడ్", ["Hybrid"]),
        ("local", "Local", "నాటు", ["Local"]),
    ],
    "Bajra": [("bold", "Bold", "లావు సజ్జలు", ["Bold"]), ("local", "Local", "నాటు", ["Local"])],
    "Sunflower": [("local", "Local", "నాటు", ["Local"]), ("bold", "Bold", "లావు గింజ", ["Bold"])],
    "Tomato": [("hybrid", "Hybrid", "హైబ్రిడ్", ["Hybrid"]), ("local", "Local (desi)", "నాటు", ["Local", "Deshi"])],
    "Maize (Fine)": [],
    "Sweet Lime": [("mousambi", "Mousambi", "బత్తాయి", ["Mousambi"])],
    "Sesame": [("black", "Black", "నల్ల నువ్వులు", ["Black"]), ("white", "White", "తెల్ల నువ్వులు", ["White"])],
    "Potato": [("red-nanital", "Red Nanital", "ఎర్ర నైనిటాల్", ["Red Nanital"])],
    "Dry Ginger": [("organic", "Organic", "సేంద్రియ", ["Ginger-Organic"]), ("fresh", "Fresh unbleached", "తాజా", ["Fresh Unbleached"])],
}
# The paddy that some mandis report as "Paddy (Fine)" is the same crop in the app.
V["Paddy (Fine)"] = V["Paddy"]
del V["Maize (Fine)"]


def rows():
    out = []
    for crop, items in V.items():
        for i, (key, en, te, aliases) in enumerate(items):
            out.append({"crop": crop, "key": key, "name_en": en, "name_te": te, "aliases": aliases, "sort": i + 1})
    return out


def sql(rs):
    q = lambda s: "'" + s.replace("'", "''") + "'"
    vals = ",\n".join(
        f"  ({q(r['crop'])}, {q(r['key'])}, {q(r['name_en'])}, {q(r['name_te'])}, array[{', '.join(q(a) for a in r['aliases'])}]::text[], {r['sort']})"
        for r in rs)
    return f"""-- Crop varieties (generated by pipeline/varieties.py). Safe to run again: it updates names and spellings.
-- The app reads this table (everyone may read it; admins may change it) and shows each variety's own mandi price.
create table if not exists public.crop_varieties (
  crop     text not null,
  key      text not null,
  name_en  text not null,
  name_te  text not null,
  aliases  text[] not null default '{{}}',      -- how mandis spell this variety in the Agmarknet feed
  sort     int  not null default 100,
  active   boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (crop, key)
);
alter table public.crop_varieties enable row level security;
drop policy if exists "varieties: everyone reads" on public.crop_varieties;
drop policy if exists "varieties: admins change" on public.crop_varieties;
create policy "varieties: everyone reads" on public.crop_varieties for select to anon, authenticated using (true);
create policy "varieties: admins change" on public.crop_varieties for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.crop_varieties to anon, authenticated;
grant insert, update, delete on public.crop_varieties to authenticated;

-- fast look-ups of one crop's prices by date (the variety card reads the last 30 days)
create index if not exists mandi_prices_crop_date_idx on public.mandi_prices (crop, arrival_date desc);

insert into public.crop_varieties (crop, key, name_en, name_te, aliases, sort) values
{vals}
on conflict (crop, key) do update set name_en = excluded.name_en, name_te = excluded.name_te,
  aliases = excluded.aliases, sort = excluded.sort, updated_at = now();

select count(*) as varieties, count(distinct crop) as crops from public.crop_varieties;
"""


if __name__ == "__main__":
    rs = rows()
    (ROOT / "supabase" / "crop_varieties.sql").write_text(sql(rs), encoding="utf-8")
    cat = {"unnamed": sorted(UNNAMED), "crops": {}}
    for r in rs:
        cat["crops"].setdefault(r["crop"], []).append({k: r[k] for k in ("key", "name_en", "name_te", "aliases")})
    (ROOT / "web" / "src" / "lib" / "varietyCatalog.json").write_text(json.dumps(cat, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(rs)} varieties for {len(cat['crops'])} crops")
