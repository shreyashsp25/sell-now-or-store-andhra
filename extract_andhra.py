"""
Download Agmarknet mandi prices and keep Andhra Pradesh (all years, all districts, all commodities).

Source: "India Mandi Daily Commodity Prices (2001-2026)" on Hugging Face
(DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026), compiled from data.gov.in /
AGMARKNET (Government Open Data License - India). One Parquet file per year, about 0.9 GB in total.

How to use:
    pip install pandas pyarrow
    python extract_andhra.py
Output: data/andhra_all_years_raw.parquet (about 1.86 million rows, 20 MB)

Each year's file is downloaded, filtered to Andhra Pradesh, and deleted, so only one year is on disk at a time.
"""
import os
import urllib.request

import pyarrow.compute as pc
import pyarrow.parquet as pq
import pyarrow as pa

BASE = ("https://huggingface.co/datasets/DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026"
        "/resolve/main/data/mandi_daily_by_year/mandi_daily_{year}.parquet")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "andhra_all_years_raw.parquet")
TMP = OUT + ".download"


def main():
    tables = []
    for year in range(2001, 2027):
        urllib.request.urlretrieve(BASE.format(year=year), TMP)
        t = pq.read_table(TMP)
        ap = t.filter(pc.match_substring(pc.utf8_lower(t["State"]), "andhra"))
        tables.append(ap)
        print(f"{year}: {t.num_rows:>9,} India rows -> {ap.num_rows:>7,} Andhra Pradesh rows")
        os.remove(TMP)
    out = pa.concat_tables(tables)
    # same column types as the notebooks expect
    df = out.to_pandas()
    df["Arrival_Date"] = df["Arrival_Date"].astype("datetime64[ns]")
    df["y"] = df["Arrival_Date"].dt.year
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    df.to_parquet(OUT, index=False)
    print(f"Saved {OUT}: {len(df):,} rows")


if __name__ == "__main__":
    main()
