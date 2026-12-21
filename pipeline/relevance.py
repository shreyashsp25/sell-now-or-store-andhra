"""Which external feature groups are relevant to which crop (modelling hypotheses, tested in Prompt 4 with and without).

Every one of the 146 app crops gets: local weather, festival calendar, source freshness, news events and private offers.
Group rules add more; crop rules add the specific links (international price series, USDA PSD commodity, procurement ...).
Output: rows (crop, feature_group, basis) for public.crop_feature_relevance, plus the series maps the feature pipeline uses.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from produce import PRODUCE  # noqa: E402

ALL = ["weather_local", "calendar", "freshness", "news_events", "private_offers"]
GROUP = {
    "Cereal": ["weather_competing", "production_ap", "production_india", "intl_price", "fx", "trade_flows", "trade_policy", "msp_procurement", "fertiliser_cost", "fuel_transport", "ndvi", "reservoir"],
    "Pulse": ["weather_competing", "production_ap", "trade_flows", "trade_policy", "msp_procurement", "fx", "fuel_transport", "ndvi"],
    "Oilseed": ["weather_competing", "production_ap", "production_india", "intl_price", "fx", "trade_flows", "trade_policy", "msp_procurement", "fertiliser_cost", "ndvi"],
    "Fibre": ["weather_competing", "production_ap", "production_india", "intl_price", "fx", "trade_flows", "trade_policy", "msp_procurement", "fertiliser_cost", "ndvi"],
    "Spice": ["weather_competing", "production_ap", "trade_flows", "trade_policy", "fx", "fuel_transport", "pest_disease"],
    "Sugar": ["production_india", "intl_price", "fx", "trade_policy"],
    "Bulb and tuber": ["weather_competing", "production_ap", "trade_flows", "trade_policy", "fuel_transport", "storage"],
    "Vegetable": ["weather_competing", "fuel_transport", "spoilage_weather"],
    "Fruit": ["weather_competing", "production_ap", "trade_flows", "fuel_transport", "spoilage_weather"],
    "Plantation": ["weather_competing", "production_india", "intl_price", "fx", "trade_flows", "trade_policy"],
    "Other": ["production_ap", "trade_flows", "trade_policy", "fx"],
    "Flower": ["fuel_transport", "spoilage_weather"],
    "Medicinal": ["trade_flows", "fx"],
}
CROP = {  # specific hypotheses named in the brief, plus obvious ones
    "Paddy": ["msp_procurement", "reservoir", "monsoon", "stocks"], "Paddy (Fine)": ["msp_procurement", "reservoir", "monsoon", "stocks"],
    "Rice": ["msp_procurement", "stocks", "monsoon"], "Wheat": ["stocks", "intl_price", "heat_stress"],
    "Cashew": ["trade_flows", "fx", "intl_price"], "Cashew Kernel": ["trade_flows", "fx"],
    "Dry Chillies": ["pest_disease", "monsoon", "intl_demand"], "Red Chilli": ["pest_disease", "monsoon", "intl_demand"],
    "Cotton": ["intl_price", "msp_procurement", "pest_disease"], "Maize": ["intl_price", "feed_demand"],
    "Tomato": ["spoilage_weather", "weather_competing"], "Onion": ["storage", "trade_policy", "stock_release"],
    "Mango": ["heat_stress", "flowering_weather", "trade_flows"], "Turmeric": ["weather_competing", "trade_flows"],
    "Groundnut": ["intl_price", "msp_procurement"], "Coconut": ["intl_price"], "Copra": ["intl_price", "msp_procurement"],
}
INTL = {"Rice": "Rice", "Paddy": "Rice", "Paddy (Fine)": "Rice", "Wheat": "Wheat", "Maize": "Maize", "Jowar": "Jowar",
        "Cotton": "Cotton", "Cotton Lint": "Cotton", "Cotton Seed": "Cotton", "Soyabean": "Soyabean",
        "Groundnut": "Groundnut", "Groundnut Kernels": "Groundnut", "Groundnut Pods": "Groundnut", "Groundnut Split": "Groundnut",
        "Sunflower": "Sunflower Seed", "Sunflower Seed": "Sunflower Seed", "Mustard": "Mustard", "Indian Colza": "Mustard",
        "Copra": "Copra", "Coconut": "Copra", "Jaggery": "Sugar", "Coffee": "Coffee", "Cocoa": "Cocoa",
        "Banana": "Banana", "Raw Banana": "Banana", "Orange": "Orange", "Kinnow": "Orange", "Sweet Lime": "Orange", "Tobacco": "Tobacco"}
PSD = {"Rice": "Rice", "Paddy": "Rice", "Paddy (Fine)": "Rice", "Wheat": "Wheat", "Maize": "Maize", "Cotton": "Cotton", "Cotton Lint": "Cotton",
       "Cotton Seed": "Cotton Seed", "Groundnut": "Groundnut", "Groundnut Kernels": "Groundnut", "Groundnut Pods": "Groundnut",
       "Groundnut Split": "Groundnut", "Soyabean": "Soyabean", "Mustard": "Mustard", "Indian Colza": "Mustard", "Sunflower": "Sunflower Seed",
       "Sunflower Seed": "Sunflower Seed", "Copra": "Copra", "Coconut": "Copra", "Jowar": "Jowar", "Bajra": "Bajra", "Millets": "Bajra",
       "Ragi": "Bajra", "Foxtail Millet": "Bajra", "Coffee": "Coffee", "Jaggery": "Sugar", "Grapes": "Grapes", "Apple": "Apple", "Barley": "Barley"}
# data.gov.in APY crop names -> app crop (district production / area / yield)
APY = {"Rice": ["Paddy", "Paddy (Fine)", "Rice"], "Maize": ["Maize"], "Jowar": ["Jowar"], "Bajra": ["Bajra"], "Ragi": ["Ragi"],
       "Wheat": ["Wheat"], "Arhar/Tur": ["Red Gram", "Red Gram Dal"], "Urad": ["Black Gram", "Black Gram Dal"], "Moong(Green Gram)": ["Green Gram", "Green Gram Dal"],
       "Gram": ["Bengal Gram", "Bengal Gram Dal", "Kabuli Chana"], "Horse-gram": ["Horse Gram"], "Groundnut": ["Groundnut", "Groundnut Pods", "Groundnut Kernels", "Groundnut Split"],
       "Sesamum": ["Sesame"], "Sunflower": ["Sunflower", "Sunflower Seed"], "Castor seed": ["Castor Seed"], "Cotton(lint)": ["Cotton", "Cotton Lint", "Cotton Seed"],
       "Dry chillies": ["Dry Chillies", "Red Chilli"], "Turmeric": ["Turmeric", "Raw Turmeric"], "Onion": ["Onion"], "Potato": ["Potato"],
       "Sugarcane": ["Jaggery"], "Tobacco": ["Tobacco"], "Coconut ": ["Coconut", "Tender Coconut", "Copra"], "Banana": ["Banana", "Raw Banana"],
       "Mango": ["Mango"], "Tomato": ["Tomato"], "Coriander": ["Coriander Seed"], "Garlic": ["Garlic"], "Ginger": ["Green Ginger", "Dry Ginger"],
       "Soyabean": ["Soyabean"], "Cashewnut": ["Cashew", "Cashew Kernel"], "Tapioca": ["Tapioca"], "Sweet potato": ["Sweet Potato"],
       "Brinjal": ["Brinjal"], "Bhindi": ["Bhindi"], "Cabbage": ["Cabbage"], "Grapes": ["Grapes"], "Papaya": ["Papaya"], "Lemon": ["Lemon", "Lime"],
       "Citrus Fruit": ["Sweet Lime", "Orange"], "Arecanut": ["Arecanut"], "Black pepper": [], "Niger seed": ["Niger Seed"], "Safflower": ["Safflower"],
       "Linseed": ["Linseed"], "Rapeseed &Mustard": ["Mustard", "Indian Colza"], "Peas & beans (Pulses)": ["Field Pea", "Cowpea"], "Masoor": ["Lentil", "Masur Dal"],
       "Cowpea(Lobia)": ["Cowpea"], "Small millets": ["Millets", "Foxtail Millet"], "Jute": ["Jute"], "Sannhamp": ["Sunhemp"], "Pome Fruit": ["Apple", "Pear"]}
# competing production regions (weather_places 'R:' geos) per crop
COMPETING = {"Dry Chillies": ["R:Khammam", "R:Warangal", "R:Byadgi"], "Red Chilli": ["R:Khammam", "R:Warangal", "R:Byadgi"],
             "Turmeric": ["R:Nizamabad", "R:Erode"], "Raw Turmeric": ["R:Nizamabad", "R:Erode"], "Cotton": ["R:Adilabad", "R:Warangal", "R:Rajkot", "R:Raichur"],
             "Maize": ["R:Davangere", "R:Warangal", "R:Nizamabad"], "Tomato": ["R:Kolar"], "Onion": ["R:Lasalgaon"], "Groundnut": ["R:Rajkot"],
             "Soyabean": ["R:Indore", "R:Adilabad"], "Wheat": ["R:Indore", "R:Ludhiana"], "Paddy": ["R:Raichur", "R:Nizamabad", "R:Ludhiana"],
             "Rice": ["R:Raichur", "R:Ludhiana"], "Mango": ["R:Krishnagiri"], "Cashew": ["R:Kollam"], "Cashew Kernel": ["R:Kollam"]}


def rows():
    out = []
    for crop, v in PRODUCE.items():
        groups = {g: "all crops" for g in ALL}
        for g in GROUP.get(v[1], []):
            groups.setdefault(g, f"group rule ({v[1]})")
        for g in CROP.get(crop, []):
            groups[g] = "crop rule"
        if crop not in INTL:
            groups.pop("intl_price", None)
        if crop not in PSD:
            groups.pop("production_india", None)
        if crop not in COMPETING and groups.get("weather_competing", "").startswith("group"):
            groups["weather_competing"] = f"group rule ({v[1]}); no region mapped yet"
        groups["arrivals"] = "all crops (no arrival quantities in any free source yet)"
        out += [(crop, g, b) for g, b in sorted(groups.items())]
    return out


def sql():
    vals = ",\n".join("({}, {}, {})".format(*("'" + x.replace("'", "''") + "'" for x in r)) for r in rows())
    return ("insert into public.crop_feature_relevance (crop, feature_group, basis) values\n" + vals +
            "\non conflict (crop, feature_group) do update set basis = excluded.basis;\n")


if __name__ == "__main__":
    r = rows()
    print(len(r), "rows for", len({x[0] for x in r}), "crops")
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(sql())

# AP Season and Crop Report crop names -> app crops (through the APY names above where the crop is the same)
_SCR_ALIAS = {"Paddy": "Rice", "Red Gram": "Arhar/Tur", "Black Gram": "Urad", "Green Gram": "Moong(Green Gram)", "Bengal Gram": "Gram",
              "Horse Gram": "Horse-gram", "Sesame": "Sesamum", "Dry Chillies": "Dry chillies", "Sunflower": "Sunflower", "Maize": "Maize",
              "Jowar": "Jowar", "Bajra": "Bajra", "Ragi": "Ragi", "Wheat": "Wheat", "Turmeric": "Turmeric", "Potato": "Potato",
              "Groundnut": "Groundnut", "Cotton": "Cotton(lint)", "Onion": "Onion"}
SCR = {k: APY[v] for k, v in _SCR_ALIAS.items() if v in APY}
