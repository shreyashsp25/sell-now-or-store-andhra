"""Regenerate supabase/all_crops.sql from pipeline/produce.py (run after adding a crop or a commodity name).
Then paste the file into the Supabase SQL editor and run it.   Usage: python pipeline/make_crops_sql.py"""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from produce import PRODUCE, key  # noqa: E402

OLD_SPELLINGS = {("ridgegourdtori", "Ridge Gourd"), ("redgramarharturwhole", "Red Gram"), ("sunflowersunflowerseed", "Sunflower")}


def main():
    rows = sorted({(key(n), c) for c, v in PRODUCE.items() for n in v[4]} | OLD_SPELLINGS)
    vals = ",\n  ".join(f"('{k}', '{c.replace(chr(39), chr(39) * 2)}')" for k, c in rows)
    tpl = (ROOT / "supabase" / "all_crops.sql").read_text()
    head, rest = tpl.split("insert into public.crop_names (name_key, crop) values\n", 1)
    tail = rest[rest.index("on conflict (name_key)"):]
    (ROOT / "supabase" / "all_crops.sql").write_text(head + "insert into public.crop_names (name_key, crop) values\n  " + vals + "\n" + tail)
    print(f"supabase/all_crops.sql: {len(rows)} commodity names for {len(PRODUCE)} crops")


if __name__ == "__main__":
    main()
