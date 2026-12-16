"""Storage costs and weather effects, from published research. Every number says where it comes from.

Costs per storage option: [loss % per month in average weather, rent Rs per quintal per month, interest % per year],
the same three numbers the app has always used, now with sources, crop-specific home-storage losses, and a weather
multiplier per district (weather.py) that raises or lowers the loss for the coming weeks.

SOURCES
[CIPHET] ICAR-CIPHET (2015) Assessment of quantitative harvest and post-harvest losses of major crops in India,
         Table 2.2 (as reproduced in the NABCONS 2022 report for MoFPI): % lost during FARM storage over the
         season (Paddy 0.39, Maize 0.21, Sorghum 0.24, Bajra 0.38, Pigeon pea 1.02, Chickpea 0.41, Black gram 0.62,
         Green gram 0.41, Groundnut 0.09, Sunflower 0.04, Cottonseed 0.04) and in GODOWNS (0.00-0.10).
[DOGR]   ICAR (2025) "Onion cold storage - potential to stabilize price fluctuation": 4 months' storage lost 5% in
         cold storage, 7.14% in the DOGR controlled structure (27 +/- 2 C, 60-65% RH) and 42-54% in ventilated
         structures without temperature/humidity control.
[NHRDF]  Environment and Ecology 40(1), 2022: NHRDF improved low-cost onion storage structure, 5.66% storage loss
         in one month.
[ONION]  Tripathi & Lawande; onion storage reviews: total losses 25-40% under ambient conditions over 4-5 months;
         high temperature + high humidity -> rotting; high temperature + low humidity -> weight loss.
[FAO-I]  FAO X5065E ch.7: optimum temperatures for storage insects mainly 25-32 C; development slows sharply
         below about 14 C.  [FAO-M] FAO T0522E: below 65-70% relative humidity many grain-degradation processes
         are slowed; FAO X5738E: beyond 70% RH mould formation sets in.
[CWC]    Central Warehousing Corporation tariff circular 2025-26: bag-basis tariffs +3% (WPI); 30% rebate for
         farmers. [CAG] CAG Andhra Pradesh 2014: APSWC allows 35% rebate to small farmers. Typical farmer cost:
         Rs 50-70 per 75 kg bag for 6 months (e-NWR farmer study, Extension Journal 2023) = Rs 11-16 per quintal
         per month before the rebate.
[CHILLI] Guntur cold storage: Rs 170-200 per 45-50 kg sack for ~10 months (PARI 2024) = Rs 34-44/q/month;
         Rs 122-124 per bag per season charged by Guntur cold stores (Springer SN Appl. Sci. 2025).
[KCC]    Crop loan interest 7% a year (Kisan Credit Card rate before prompt-repayment incentive).

[NABCONS] NABCONS (2022) Study to determine post-harvest losses of agri-produces in India (for MoFPI), national
         tables 6.1-6.3 and 6.6: % lost in FARM-LEVEL STORAGE and in GODOWNS per crop (paddy 0.40 / 0.06, maize
         0.17 / 0.003, bajra 0.31 / 0.13, sorghum 0.23 / 0.05, pigeon pea 0.52 / 0.12, chickpea 0.21 / 0.23,
         green gram 0.36 / 0.02, black gram 0.51 / 0.03, groundnut 0.08 / 0.05, sunflower 0.05 / 0.02,
         cottonseed 0.07 / 0.01, mustard 0.07 / 0.05, soybean 0.78 / 0.11, chilli 0.93 / 0.08, turmeric 0.06 / 0.49,
         coriander 0.06 / 0.00, cashew 0.02 / 0.00). Farm storage lasted "a few days to a few months".
[PEST]   Pulse beetles (bruchids) multiply inside the seed and damage grows fast with storage time (e.g. 9% weight
         loss in cowpea in 90 days under infestation; Plant Archives 2025); weevils in cereals more slowly; oilseeds,
         cashew and jaggery suffer mostly from damp (mould, aflatoxin, moisture uptake; jaggery is hygroscopic and
         spoils in monsoon humidity: PMC10076478, Sugar Tech); spices from cigarette beetle and mould.

ASSUMPTIONS (ours, stated in the app's "How we count" note):
- Each crop's monthly loss in home storage = the average of the CIPHET (2015) and NABCONS (2022) farm-storage
  figures, spread over 3 months (the surveys: "a few days to a few months"). No minimum is added.
- Warehouse: the average of the two surveys' godown figures, spread over 3 months.
- Damage grows with storage time for living pests: per crop group a factor for 4 / 8 / 12 weeks (CLASSES).
- How much heat and damp matter differs by crop group (exponents in CLASSES); the shape of the effect is FAO's.
- Crops not in the surveys (castor, ajwain, tamarind, jaggery) use similar crops and are marked "estimate".
- "Poor home storage" (not covered, no pest control) = 3 x home storage: an estimate.
- Rents not covered by a source above (onion, potato stores) are estimates, marked "estimate", and replaced by
  the median of farmers' approved reports in a district as soon as there are at least 3.
"""

INTEREST = 7.0                     # [KCC]
SURVEY_MONTHS = 3.0                # assumption: "a few days to a few months" of farm storage behind the survey figures

# crop group: (heat exponent, damp exponent, damage growth for 4/8/12 weeks of storage)  [PEST, FAO-I, FAO-M]
CLASSES = {
    "cereal":  (1.0, 1.0, {4: 1.0, 8: 1.15, 12: 1.3}),    # weevils, grain moths, mould
    "pulse":   (1.3, 0.8, {4: 1.0, 8: 1.35, 12: 1.7}),    # bruchids: fast-multiplying, heat-driven
    "oilseed": (0.6, 1.5, {4: 1.0, 8: 1.1, 12: 1.2}),     # few insects; damp -> mould/aflatoxin, heat -> rancid
    "spice":   (1.0, 1.3, {4: 1.0, 8: 1.2, 12: 1.4}),     # cigarette beetle + mould
    "nut":     (0.5, 1.2, {4: 1.0, 8: 1.05, 12: 1.1}),    # raw cashew: mostly mould
    "sugar":   (0.3, 2.0, {4: 1.0, 8: 1.1, 12: 1.2}),     # jaggery: takes up moisture in damp weather
}

# crop: (group, CIPHET farm %, NABCONS farm %, CIPHET godown %, NABCONS godown %, source note)
# None = not in that survey. Figures are % lost over the farm storage period.
CROPS = {
    "Paddy":             ("cereal", 0.39, 0.40, 0.07, 0.06, None),
    "Rice":              ("cereal", 0.39, 0.40, 0.07, 0.06, "paddy figures"),
    "Maize":             ("cereal", 0.21, 0.17, 0.04, 0.003, None),
    "Jowar":             ("cereal", 0.24, 0.23, 0.08, 0.05, None),
    "Bajra":             ("cereal", 0.38, 0.31, 0.02, 0.13, None),
    "Red Gram":          ("pulse", 1.02, 0.52, 0.10, 0.12, None),
    "Bengal Gram":       ("pulse", 0.41, 0.21, 0.04, 0.23, None),
    "Black Gram":        ("pulse", 0.62, 0.51, 0.04, 0.03, None),
    "Green Gram":        ("pulse", 0.41, 0.36, 0.00, 0.02, None),
    "Groundnut":         ("oilseed", 0.09, 0.08, 0.06, 0.05, None),
    "Groundnut Kernels": ("oilseed", 0.09, 0.08, 0.06, 0.05, "groundnut figures"),
    "Sunflower":         ("oilseed", 0.04, 0.05, None, 0.02, None),
    "Cotton":            ("oilseed", 0.04, 0.07, 0.01, 0.01, "cottonseed figures"),
    "Castor Seed":       ("oilseed", None, 0.07, None, 0.05, "estimate: median of the surveyed oilseeds"),
    "Dry Chillies":      ("spice", None, 0.93, None, 0.08, None),
    "Turmeric":          ("spice", None, 0.06, None, 0.49, None),
    "Ajwain":            ("spice", None, 0.06, None, 0.00, "estimate: coriander (seed spice) figures"),
    "Tamarind":          ("spice", None, 0.06, None, 0.08, "estimate: median of the surveyed spices"),
    "Cashew":            ("nut", None, 0.02, None, 0.00, None),
    "Jaggery":           ("sugar", None, None, None, None, "estimate: no survey figures"),
}
JAGGERY_HOME = 0.5                 # % a month, estimate (no survey; hygroscopic, spoils in monsoon humidity)


def _mean(*xs):
    v = [x for x in xs if x is not None]
    return sum(v) / len(v) if v else None


def crop_info(crop):
    """(group, home loss %/month, warehouse loss %/month, loss source)."""
    c = CROPS.get(crop)
    if c is None:
        return "cereal", 0.5, 0.03, "estimate"
    group, cf, nf, cg, ng, note = c
    farm, god = _mean(cf, nf), _mean(cg, ng)
    home = round(farm / SURVEY_MONTHS, 3) if farm is not None else JAGGERY_HOME
    ware = round(god / SURVEY_MONTHS, 3) if god is not None else round(home / 5, 3)
    src = "estimate" if (note or "").startswith("estimate") else "CIPHET+NABCONS" if cf is not None else "NABCONS"
    return group, home, ware, src


def growth_for(crop):
    return CLASSES[crop_info(crop)[0]][2]


# option -> (loss %/month, rent Rs/q/month, interest %/yr, weather kind, loss source, rent source, growth 4/8/12 weeks)
def options_for(kind, crop):
    flat = {4: 1.0, 8: 1.0, 12: 1.0}
    if kind == "Durable":
        group, home, ware, src = crop_info(crop)
        g = CLASSES[group][2]
        return {
            "Home storage in bags": (home, 0.0, INTEREST, group, src, "none", g),
            "Warehouse": (ware, 10.0, INTEREST, "warehouse", src, "CWC", flat),
            "Poor home storage": (round(3 * home, 3), 0.0, INTEREST, group, "estimate", "none", g),
        }
    if kind == "Dry chillies":
        group, home, ware, src = crop_info("Dry Chillies")
        return {
            "Cold storage": (ware, 40.0, INTEREST, "controlled", "NABCONS", "CHILLI", flat),
            "Farm storage": (home, 0.0, INTEREST, "spice", "NABCONS", "none", CLASSES["spice"][2]),
        }
    if kind == "Onion":
        return {
            "Farm ventilated storage": (10.0, 5.0, INTEREST, "onion", "DOGR", "estimate", flat),
            "Well-managed storage": (5.66, 15.0, INTEREST, "onion_managed", "NHRDF", "estimate", flat),
            "Cold storage": (1.25, 50.0, INTEREST, "controlled", "DOGR", "estimate", flat),
        }
    if kind == "Potato":
        return {
            "Cold storage": (1.0, 30.0, INTEREST, "controlled", "estimate", "estimate", flat),
            "Farm heap": (6.0, 0.0, INTEREST, "onion", "estimate", "none", flat),
        }
    return {}


# ---------------------------------------------------------------- weather multipliers (one day of weather)
def m_durable(t, rh):
    """Insects and mould in bagged grain, pulses, oilseeds, dry chillies.
    Insects: rate roughly doubles per 10 C, optimum 25-32 C, near-standstill below ~14 C [FAO-I].
    Mould: none below 65% RH, rising above it [FAO-M]; the slope (x2.5 at 85% RH) is our assumption."""
    f_t = 0.25 if t < 14 else min(2.0, max(0.25, 2 ** ((t - 27.0) / 10.0)))
    f_rh = 1.0 if rh <= 65 else min(2.5, 1.0 + (rh - 65.0) / 20.0 * 1.5)
    return f_t * f_rh


def m_onion(t, rh):
    """Onion (and potato heaps) in ventilated storage [ONION]: hot + humid -> rotting, hot + dry -> weight loss."""
    rot = 1.0 + max(0.0, rh - 70.0) / 10.0 * 0.5 if t >= 25 else 1.0
    dry = 1.0 + max(0.0, t - 32.0) / 5.0 * 0.5 if rh < 60 else 1.0
    cool = 0.8 if t < 20 else 1.0
    return rot * dry * cool


def _group_kind(a, b):
    """Heat and damp effects of m_durable, each raised to the crop group's exponent."""
    def f(t, rh):
        f_t = 0.25 if t < 14 else min(2.0, max(0.25, 2 ** ((t - 27.0) / 10.0)))
        f_rh = 1.0 if rh <= 65 else min(2.5, 1.0 + (rh - 65.0) / 20.0 * 1.5)
        return (f_t ** a) * (f_rh ** b)
    return f


KINDS = {
    "durable": m_durable,
    **{g: _group_kind(a, b) for g, (a, b, _) in CLASSES.items()},
    "warehouse": lambda t, rh: 1.0 + 0.5 * (m_durable(t, rh) - 1.0),        # fumigated, raised floors: half the effect
    "onion": m_onion,
    "onion_managed": lambda t, rh: 1.0 + 0.5 * (m_onion(t, rh) - 1.0),
    "controlled": lambda t, rh: 1.0,                                         # cold store: weather does not matter
}
