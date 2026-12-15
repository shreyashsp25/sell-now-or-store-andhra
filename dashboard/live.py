"""
Live mandi prices (Agmarknet via data.gov.in), fetched twice a day by Supabase into public.mandi_prices
(see supabase/live_prices.sql). Prices are public, so they are read with the public key, signed in or not.

The portal now uses the 26 districts of 2022 and adds " APMC" to market names; the models use the 13 older
districts. Each live market is matched to the stored market of the same name (and so to its old district);
markets that are new get their old district from NEW_TO_OLD.
"""
from __future__ import annotations

import re

import pandas as pd
import streamlit as st

NEW_TO_OLD = {
    "srikakulam": "Srikakulam", "parvathipurammanyam": "Vijayanagaram", "vizianagaram": "Vijayanagaram",
    "vijayanagaram": "Vijayanagaram", "allurisitharamaraju": "Visakhapatnam", "visakhapatnam": "Visakhapatnam",
    "anakapalli": "Visakhapatnam", "anakapally": "Visakhapatnam", "kakinada": "East Godavari",
    "eastgodavari": "East Godavari", "drbraambedkarkonaseema": "East Godavari", "drbrambedkarkonaseema": "East Godavari", "drbrakonaseema": "East Godavari",
    "konaseema": "East Godavari", "polavaram": "West Godavari", "eluru": "West Godavari", "westgodavari": "West Godavari",
    "ntr": "Krishna", "krishna": "Krishna", "palnadu": "Guntur", "guntur": "Guntur", "bapatla": "Guntur",
    "prakasam": "Prakasam", "markapuram": "Prakasam", "spsnellore": "Nellore", "sripottisriramulunellore": "Nellore",
    "nellore": "Nellore", "kurnool": "Kurnool", "nandyal": "Kurnool", "ananthapuramu": "Anantapur",
    "anantapuramu": "Anantapur", "anantapur": "Anantapur", "srisathyasai": "Anantapur", "ysrkadapa": "Cuddapah",
    "kadapa": "Cuddapah", "cuddapah": "Cuddapah", "annamayya": "Cuddapah", "tirupathi": "Chittor",
    "tirupati": "Chittor", "chittor": "Chittor", "chittoor": "Chittor", "madanapalle": "Chittor",
}


def norm(s):
    s = re.sub(r"\s+apmc$", "", str(s).strip().lower())
    return re.sub(r"[^a-z0-9]", "", s)


def _config():
    try:
        s = st.secrets.get("supabase", {})
        return (s.get("url", "").rstrip("/"), s.get("anon_key", "")) if s.get("url") and s.get("anon_key") else None
    except Exception:
        return None


def _fetch_all(table, query, page=1000, max_rows=200_000):
    """Read every row of a table or view (the API returns at most 1,000 rows per call)."""
    import httpx
    url, key = _config()
    rows, start = [], 0
    with httpx.Client(timeout=30) as c:
        while start < max_rows:
            r = c.get(f"{url}/rest/v1/{table}?{query}", headers={
                "apikey": key, "Authorization": f"Bearer {key}", "Range-Unit": "items",
                "Range": f"{start}-{start + page - 1}"})
            r.raise_for_status()
            chunk = r.json()
            rows += chunk
            if len(chunk) < page:
                break
            start += page
    return rows


@st.cache_data(ttl=1800, show_spinner=False)
def load_live(_market_district: dict, panel_last: str, source: str = ""):
    """Weekly and latest daily live prices for the 25 crops. Refreshed every 30 minutes.
    Returns (weekly, daily, status) where status is '' or a short error."""
    if _config() is None:
        return pd.DataFrame(), pd.DataFrame(), "not set up"
    try:
        wk = pd.DataFrame(_fetch_all("mandi_weekly", f"select=crop,district,market,week,price,n_reports,last_day"
                                                    f"&week=gte.{panel_last}&order=week"))
        since = (pd.Timestamp.today().normalize() - pd.Timedelta(days=21)).date().isoformat()
        dy = pd.DataFrame(_fetch_all("mandi_prices", f"select=crop,district,market,arrival_date,modal_price,variety"
                                                    f"&crop=not.is.null&modal_price=gte.100&arrival_date=gte.{since}"
                                                    f"&order=arrival_date.desc"))
    except Exception as e:  # the forecast desk must keep working without live prices
        return pd.DataFrame(), pd.DataFrame(), f"live prices unavailable ({type(e).__name__})"
    for df in (wk, dy):
        if df.empty:
            continue
        df["market_key"] = df["market"].map(norm)
        df["old_district"] = df["market_key"].map(_market_district)
        miss = df["old_district"].isna()
        df.loc[miss, "old_district"] = df.loc[miss, "district"].map(lambda d: NEW_TO_OLD.get(norm(d)))
        df.dropna(subset=["old_district"], inplace=True)
    if not wk.empty:
        wk["week"] = pd.to_datetime(wk["week"])
        wk["last_day"] = pd.to_datetime(wk["last_day"])
        wk["price"] = wk["price"].astype(float)
    if not dy.empty:
        dy["arrival_date"] = pd.to_datetime(dy["arrival_date"])
        dy["modal_price"] = dy["modal_price"].astype(float)
    return wk, dy, ""


def clean_against(wk, panel, crop):
    """Drop live weekly prices far from the crop's recent stored level (wrong unit or odd variety)."""
    w = wk[wk["crop"] == crop] if not wk.empty else wk
    if w.empty:
        return w
    p = panel[(panel["commodity"] == crop) & panel["price"].notna()]
    ref = p.loc[p["week"] > p["week"].max() - pd.Timedelta(weeks=104), "price"].median()
    if pd.isna(ref):
        return w
    return w[(w["price"] >= 0.3 * ref) & (w["price"] <= 3.5 * ref)]
