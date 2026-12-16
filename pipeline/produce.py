"""Every crop traded in Andhra Pradesh mandis that the app knows about: one place for names, Telugu, group and picture.

Each entry: English name -> (Telugu name, group, perishable, icon, [Agmarknet commodity names]).
The commodity names are compared after removing everything but letters, so "Paddy(Common)" and
"Paddy (Dhan)(Common)" both match. Livestock, fish, cooked or processed goods (dal, oil, ghee, flour, sugar),
firewood and forest collections are not crops and are left out on purpose.

How a crop is shown in the app is decided every day by build_models.py from the data, not here:
  full    - long price history and recent prices; forecast tested on years the model never saw
  caution - long history but few recent prices; shown with a "less sure" note, only if the test is passed
  prices  - live mandi prices only (not enough history to forecast, or the forecast did not pass the test)
"""
import re

# the 25 crops of the research notebooks keep exactly their names and pictures
PRODUCE = {
    # ---- the 25 modelled crops (notebooks 1-6)
    "Paddy": ("వరి", "Cereal", False, "🌾", ["Paddy (Dhan)(Common)", "Paddy (Common)"]),
    "Rice": ("బియ్యం", "Cereal", False, "🍚", ["Rice"]),
    "Maize": ("మొక్కజొన్న", "Cereal", False, "🌽", ["Maize"]),
    "Jowar": ("జొన్న", "Cereal", False, "🌿", ["Jowar (Sorghum)"]),
    "Bengal Gram": ("శనగలు", "Pulse", False, "🫘", ["Bengal Gram (Gram)(Whole)"]),
    "Black Gram": ("మినుములు", "Pulse", False, "⚫", ["Black Gram (Urd Beans)(Whole)"]),
    "Red Gram": ("కందులు", "Pulse", False, "🟤", ["Arhar (Tur/Red Gram)(Whole)", "Red Gram", "Red gram/Arhar/Tur(whole)"]),
    "Groundnut": ("వేరుశనగ", "Oilseed", False, "🥜", ["Groundnut"]),
    "Sunflower": ("పొద్దుతిరుగుడు", "Oilseed", False, "🌻", ["Sunflower", "Sunflower/Sunflower Seed"]),
    "Castor Seed": ("ఆముదం గింజలు", "Oilseed", False, "🌱", ["Castor Seed"]),
    "Cotton": ("పత్తి", "Fibre", False, "☁️", ["Cotton"]),
    "Turmeric": ("పసుపు", "Spice", False, "🟡", ["Turmeric"]),
    "Dry Chillies": ("ఎండు మిర్చి", "Spice", False, "🌶️", ["Dry Chillies"]),
    "Ajwain": ("వాము", "Spice", False, "🍃", ["Ajwan"]),
    "Jaggery": ("బెల్లం", "Sugar", False, "🟫", ["Gur (Jaggery)"]),
    "Onion": ("ఉల్లిపాయ", "Bulb and tuber", False, "🧅", ["Onion"]),
    "Potato": ("బంగాళాదుంప", "Bulb and tuber", False, "🥔", ["Potato"]),
    "Tomato": ("టమాటా", "Vegetable", True, "🍅", ["Tomato"]),
    "Brinjal": ("వంకాయ", "Vegetable", True, "🍆", ["Brinjal"]),
    "Green Chilli": ("పచ్చి మిర్చి", "Vegetable", True, "🫑", ["Green Chilli"]),
    "Cabbage": ("క్యాబేజీ", "Vegetable", True, "🥬", ["Cabbage"]),
    "Ridge Gourd": ("బీరకాయ", "Vegetable", True, "🥒", ["Ridgeguard (Tori)", "Ridge Gourd (Tori)"]),
    "Cluster Beans": ("గోరుచిక్కుడు", "Vegetable", True, "🫛", ["Cluster beans"]),
    "Lemon": ("నిమ్మకాయ", "Fruit", True, "🍋", ["Lemon"]),
    "Lime": ("నిమ్మ (లైమ్)", "Fruit", True, "🍋", ["Lime"]),

    # ---- more crops sold in Andhra mandis
    # cereals and millets
    "Paddy (Fine)": ("వరి (సన్న రకం)", "Cereal", False, "🌾", ["Paddy(Fine/Superfine/Grade A)", "Paddy (Dhan)(Basmati)"]),
    "Ragi": ("రాగులు", "Cereal", False, "🟠", ["Ragi (Finger Millet)"]),
    "Bajra": ("సజ్జలు", "Cereal", False, "🌾", ["Bajra (Pearl Millet/Cumbu)"]),
    "Foxtail Millet": ("కొర్రలు", "Cereal", False, "🌾", ["Foxtail Millet (Navane)"]),
    "Millets": ("చిరుధాన్యాలు", "Cereal", False, "🌾", ["Millets"]),
    "Wheat": ("గోధుమలు", "Cereal", False, "🌾", ["Wheat"]),
    # pulses
    "Green Gram": ("పెసలు", "Pulse", False, "🟢", ["Green Gram (Moong)(Whole)"]),
    "Horse Gram": ("ఉలవలు", "Pulse", False, "🫘", ["Kulthi (Horse Gram)"]),
    "Cowpea": ("అలసందలు", "Pulse", False, "🫘", ["Cowpea (Lobia/Karamani)", "Alasande Gram"]),
    "Soyabean": ("సోయాబీన్", "Pulse", False, "🫘", ["Soyabean"]),
    # oilseeds
    "Sesame": ("నువ్వులు", "Oilseed", False, "⚪", ["Sesamum (Sesame,Gingelly,Til)"]),
    "Groundnut Kernels": ("వేరుశనగ పప్పు", "Oilseed", False, "🥜", ["Ground Nut Seed"]),
    "Mustard": ("ఆవాలు", "Oilseed", False, "🟡", ["Mustard"]),
    "Niger Seed": ("వెర్రి నువ్వులు", "Oilseed", False, "⚫", ["Niger Seed (Ramtil)"]),
    "Safflower": ("కుసుమలు", "Oilseed", False, "🌼", ["Safflower"]),
    # plantation and nuts
    "Cashew": ("జీడి గింజలు", "Plantation", False, "🌰", ["Cashewnuts"]),
    "Coconut": ("కొబ్బరికాయ", "Plantation", True, "🥥", ["Coconut"]),
    "Tender Coconut": ("కొబ్బరి బొండం", "Plantation", True, "🥥", ["Tender Coconut"]),
    "Copra": ("ఎండు కొబ్బరి", "Plantation", False, "🥥", ["Copra"]),
    "Arecanut": ("వక్కలు", "Plantation", False, "🟤", ["Arecanut (Betelnut/Supari)"]),
    "Coffee": ("కాఫీ గింజలు", "Plantation", False, "☕", ["Coffee"]),
    # spices
    "Tamarind": ("చింతపండు", "Spice", False, "🍂", ["Tamarind Fruit"]),
    "Red Chilli": ("ఎర్ర మిర్చి", "Spice", False, "🌶️", ["Chili Red"]),
    "Dry Ginger": ("శొంఠి", "Spice", False, "🫚", ["Ginger (Dry)"]),
    "Garlic": ("వెల్లుల్లి", "Spice", False, "🧄", ["Garlic"]),
    "Coriander Seed": ("ధనియాలు", "Spice", False, "🟤", ["Corriander seed"]),
    # fibre and others
    "Jute": ("జనుము", "Fibre", False, "🧵", ["Jute"]),
    "Tobacco": ("పొగాకు", "Other", False, "🍂", ["Tobacco"]),
    # vegetables
    "Cauliflower": ("కాలీఫ్లవర్", "Vegetable", True, "🥦", ["Cauliflower"]),
    "Bhindi": ("బెండకాయ", "Vegetable", True, "🫛", ["Bhindi (Ladies Finger)"]),
    "Carrot": ("క్యారెట్", "Vegetable", True, "🥕", ["Carrot"]),
    "Bitter Gourd": ("కాకరకాయ", "Vegetable", True, "🥒", ["Bitter gourd"]),
    "Bottle Gourd": ("సొరకాయ", "Vegetable", True, "🥒", ["Bottle gourd"]),
    "Snake Gourd": ("పొట్లకాయ", "Vegetable", True, "🥒", ["Snakeguard"]),
    "Ivy Gourd": ("దొండకాయ", "Vegetable", True, "🥒", ["Little gourd (Kundru)"]),
    "Cucumber": ("దోసకాయ", "Vegetable", True, "🥒", ["Cucumbar (Kheera)"]),
    "Pumpkin": ("గుమ్మడికాయ", "Vegetable", True, "🎃", ["Pumpkin", "Sweet Pumpkin"]),
    "Beetroot": ("బీట్‌రూట్", "Vegetable", True, "🟣", ["Beetroot"]),
    "Radish": ("ముల్లంగి", "Vegetable", True, "🥕", ["Raddish"]),
    "Beans": ("చిక్కుడుకాయ", "Vegetable", True, "🫛", ["Beans", "French Beans (Frasbean)"]),
    "Green Peas": ("పచ్చి బఠాణీ", "Vegetable", True, "🫛", ["Green Peas", "Peas Wet", "Peas cod"]),
    "Drumstick": ("మునగకాయ", "Vegetable", True, "🥢", ["Drumstick"]),
    "Raw Banana": ("అరటికాయ", "Vegetable", True, "🍌", ["Banana - Green"]),
    "Coriander Leaves": ("కొత్తిమీర", "Vegetable", True, "🌿", ["Coriander (Leaves)"]),
    "Leafy Vegetables": ("ఆకుకూరలు", "Vegetable", True, "🥬", ["Leafy Vegetable"]),
    "Capsicum": ("క్యాప్సికమ్", "Vegetable", True, "🫑", ["Capsicum", "Chilly Capsicum"]),
    "Green Ginger": ("అల్లం", "Bulb and tuber", True, "🫚", ["Ginger (Green)"]),
    "Elephant Yam": ("కంద", "Bulb and tuber", True, "🍠", ["Yam", "Elephant Yam (Suran)", "Yam (Ratalu)"]),
    "Sweet Potato": ("చిలగడదుంప", "Bulb and tuber", True, "🍠", ["Sweet Potato"]),
    "Colocasia": ("చేమదుంప", "Bulb and tuber", True, "🍠", ["Colacasia"]),
    "Tapioca": ("కర్రపెండలం", "Bulb and tuber", True, "🍠", ["Tapioca"]),
    # fruits
    "Banana": ("అరటి పండ్లు", "Fruit", True, "🍌", ["Banana"]),
    "Mango": ("మామిడి", "Fruit", True, "🥭", ["Mango", "Mango (Raw-Ripe)"]),
    "Papaya": ("బొప్పాయి", "Fruit", True, "🍈", ["Papaya", "Papaya (Raw)"]),
    "Sweet Lime": ("బత్తాయి", "Fruit", True, "🍊", ["Mousambi (Sweet Lime)"]),
    "Orange": ("కమలాపండు", "Fruit", True, "🍊", ["Orange"]),
    "Guava": ("జామకాయ", "Fruit", True, "🍐", ["Guava"]),
    "Sapota": ("సపోటా", "Fruit", True, "🟤", ["Chikoos (Sapota)"]),
    "Custard Apple": ("సీతాఫలం", "Fruit", True, "🍏", ["Seetapal"]),
    "Jack Fruit": ("పనస", "Fruit", True, "🍈", ["Jack Fruit", "Jack Fruit(Ripe)"]),
    "Pineapple": ("అనాస", "Fruit", True, "🍍", ["Pineapple"]),
    "Watermelon": ("పుచ్చకాయ", "Fruit", True, "🍉", ["Water Melon"]),
    "Muskmelon": ("కర్బూజ", "Fruit", True, "🍈", ["Karbuja (Musk Melon)"]),
    "Grapes": ("ద్రాక్ష", "Fruit", True, "🍇", ["Grapes"]),
    "Pomegranate": ("దానిమ్మ", "Fruit", True, "🔴", ["Pomegranate"]),
    # flowers
    "Marigold": ("బంతి పూలు", "Flower", True, "🌼", ["Marigold (Calcutta)"]),
}

ORIGINAL_25 = list(PRODUCE)[:25]


def key(name: str) -> str:
    """Agmarknet name -> letters only, lower case (the same rule the database uses)."""
    return re.sub(r"[^a-z]", "", str(name).lower())


# commodity key -> crop name
COMMODITY_TO_CROP = {key(n): crop for crop, v in PRODUCE.items() for n in v[4]}
assert len(COMMODITY_TO_CROP) == sum(len(v[4]) for v in PRODUCE.values()), "a commodity name is listed twice"
