"""Shared settings for the Andhra Pradesh notebooks: crops, regions, storage types and chart style.

Every notebook imports this file, so a crop or region is defined once and used the same way everywhere.
"""
import matplotlib.pyplot as plt

SEED = 42
HORIZONS = [4, 8, 12]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

# Agmarknet commodity name -> short name used in this project.
# "Red Gram" and "Arhar (Tur/Red Gram)(Whole)" are the same product: the portal renamed it in 2016
# (Notebook 1 checks this), so both are mapped to one name.
COMMODITY_NAMES = {
    "Paddy (Dhan)(Common)": "Paddy", "Rice": "Rice", "Groundnut": "Groundnut",
    "Bengal Gram (Gram)(Whole)": "Bengal Gram", "Tomato": "Tomato", "Black Gram (Urd Beans)(Whole)": "Black Gram",
    "Maize": "Maize", "Gur (Jaggery)": "Jaggery", "Cotton": "Cotton", "Jowar (Sorghum)": "Jowar",
    "Sunflower": "Sunflower", "Turmeric": "Turmeric", "Onion": "Onion", "Dry Chillies": "Dry Chillies",
    "Banana": "Banana", "Brinjal": "Brinjal", "Green Chilli": "Green Chilli", "Cabbage": "Cabbage",
    "Ridgeguard (Tori)": "Ridge Gourd", "Castor Seed": "Castor Seed", "Potato": "Potato",
    "Arhar (Tur/Red Gram)(Whole)": "Red Gram", "Red Gram": "Red Gram", "Lemon": "Lemon", "Lime": "Lime",
    "Ajwan": "Ajwain", "Cluster beans": "Cluster Beans",
}

# The crops modelled (chosen in Notebook 1: >= 12 years of data, >= 500 weeks, still reported after 2017,
# and one price unit across markets; Banana fails the unit check and is left out)
CROPS = ["Paddy", "Rice", "Maize", "Jowar", "Bengal Gram", "Black Gram", "Red Gram", "Groundnut", "Sunflower",
         "Castor Seed", "Cotton", "Turmeric", "Dry Chillies", "Ajwain", "Jaggery", "Onion", "Potato",
         "Tomato", "Brinjal", "Green Chilli", "Cabbage", "Ridge Gourd", "Cluster Beans", "Lemon", "Lime"]

CROP_GROUP = {
    "Paddy": "Cereal", "Rice": "Cereal", "Maize": "Cereal", "Jowar": "Cereal",
    "Bengal Gram": "Pulse", "Black Gram": "Pulse", "Red Gram": "Pulse",
    "Groundnut": "Oilseed", "Sunflower": "Oilseed", "Castor Seed": "Oilseed",
    "Cotton": "Fibre", "Turmeric": "Spice", "Dry Chillies": "Spice", "Ajwain": "Spice", "Jaggery": "Sugar",
    "Onion": "Bulb and tuber", "Potato": "Bulb and tuber",
    "Tomato": "Vegetable", "Brinjal": "Vegetable", "Green Chilli": "Vegetable", "Cabbage": "Vegetable",
    "Ridge Gourd": "Vegetable", "Cluster Beans": "Vegetable", "Banana": "Fruit", "Lemon": "Fruit", "Lime": "Fruit",
}
# Perishable crops keep for days, not weeks: their prices are forecast, but the 4-12 week storage simulation
# is only run for crops a farmer can actually hold.
PERISHABLE = [c for c in CROPS if CROP_GROUP[c] in ("Vegetable", "Fruit")]
STORABLE = [c for c in CROPS if c not in PERISHABLE]

# Andhra Pradesh's 13 districts (plus three of the 2022 new districts that appear in 2025-2026) grouped into
# four regions, the way the state is usually described: North Coastal, the Godavari-Krishna delta,
# South Coastal and Rayalaseema.
REGION = {
    "Srikakulam": "North Coastal", "Vijayanagaram": "North Coastal", "Visakhapatnam": "North Coastal",
    "Alluri Sitharama Raju": "North Coastal",
    "East Godavari": "Godavari-Krishna", "West Godavari": "Godavari-Krishna", "Krishna": "Godavari-Krishna",
    "Guntur": "South Coastal", "Palnadu": "South Coastal", "Prakasam": "South Coastal", "Nellore": "South Coastal",
    "Kurnool": "Rayalaseema", "Anantapur": "Rayalaseema", "Cuddapah": "Rayalaseema", "Chittor": "Rayalaseema",
    "Annamayya": "Rayalaseema",
}
REGION_ORDER = ["North Coastal", "Godavari-Krishna", "South Coastal", "Rayalaseema"]

# Chart style (same as the Karnataka notebooks)
BLUE, ORANGE, AQUA, VIOLET = "#2a78d6", "#eb6834", "#1baf7a", "#6250d6"
INK, MUTED, GRID = "#0b0b0b", "#52514e", "#e4e3df"
GROUP_COLOR = {"Cereal": BLUE, "Pulse": VIOLET, "Oilseed": "#c9a227", "Fibre": "#8f8e89", "Spice": "#c0392b",
               "Sugar": "#8d5a2b", "Bulb and tuber": ORANGE, "Vegetable": AQUA, "Fruit": "#e377c2"}
REGION_COLOR = dict(zip(REGION_ORDER, [VIOLET, AQUA, ORANGE, BLUE]))
# Four crops used for the detailed charts: a staple, the state's famous spice, a semi-perishable and a vegetable
SHOWCASE = ["Paddy", "Dry Chillies", "Onion", "Tomato"]
SHOW_COLOR = {"Paddy": BLUE, "Dry Chillies": "#c0392b", "Onion": ORANGE, "Tomato": AQUA}


def style():
    plt.rcParams.update({
        "figure.dpi": 110, "axes.spines.top": False, "axes.spines.right": False,
        "axes.edgecolor": MUTED, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED,
        "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.8, "axes.axisbelow": True,
        "axes.titleweight": "bold", "axes.titlecolor": INK, "font.size": 10,
    })


def slug(crop):
    """File-name version of a crop name: 'Dry Chillies' -> 'dry_chillies'."""
    return crop.lower().replace(" ", "_")


from sklearn.base import BaseEstimator, RegressorMixin


class EnsembleModel(RegressorMixin, BaseEstimator):
    """Average of several fitted models' forecasts (Notebook 5). Kept here so saved ensembles can be loaded anywhere."""

    def __init__(self, members=None):
        self.members = members

    def fit(self, X, y):
        for m in self.members:
            m.fit(X, y)
        return self

    def predict(self, X):
        import numpy as np
        return np.mean([m.predict(X) for m in self.members], axis=0)
