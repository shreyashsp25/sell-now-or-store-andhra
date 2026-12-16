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

ASSUMPTIONS (ours, stated in the app's "How we count" note):
- Survey season losses are spread over 4 months of typical farm storage, with a floor of 0.25% a month for
  moisture shrink and handling that the surveys do not count.
- Rents not covered by a source above (onion, potato stores) are estimates, marked "estimate", and replaced by
  the median of farmers' approved reports in a district as soon as there are at least 3.
"""

INTEREST = 7.0                     # [KCC]
SURVEY_MONTHS = 4.0                # assumption: typical farm storage period behind the survey percentages
FLOOR = 0.25                       # assumption: % per month moisture shrink / handling not in the surveys

# % lost in farm storage over the season [CIPHET 2015]
FARM_SEASON_LOSS = {
    "Paddy": 0.39, "Rice": 0.39, "Paddy (Fine)": 0.39, "Maize": 0.21, "Jowar": 0.24, "Bajra": 0.38,
    "Red Gram": 1.02, "Bengal Gram": 0.41, "Black Gram": 0.62, "Green Gram": 0.41,
    "Groundnut": 0.09, "Groundnut Kernels": 0.09, "Sunflower": 0.04, "Cotton": 0.04,
}
GODOWN_MONTHLY = 0.05              # [CIPHET] godown losses 0.00-0.10% per season -> ~0.05%/month


def home_loss(crop):
    """% per month for home storage in bags, average weather."""
    season = FARM_SEASON_LOSS.get(crop)
    if season is None:
        return 0.5                 # crops not in the surveys: assumption, shown as "estimate"
    return round(max(FLOOR, season / SURVEY_MONTHS), 3)


# option -> (loss %/month, rent Rs/q/month, interest %/yr, weather kind, loss source, rent source)
def options_for(kind, crop):
    if kind == "Durable":
        return {
            "Home storage in bags": (home_loss(crop), 0.0, INTEREST, "durable",
                                     "CIPHET" if crop in FARM_SEASON_LOSS else "estimate", "none"),
            "Warehouse": (GODOWN_MONTHLY, 10.0, INTEREST, "warehouse", "CIPHET", "CWC"),
            "Poor home storage": (round(3 * home_loss(crop), 3), 0.0, INTEREST, "durable", "estimate", "none"),
        }
    if kind == "Dry chillies":
        return {
            "Cold storage": (0.2, 40.0, INTEREST, "controlled", "estimate", "CHILLI"),
            "Farm storage": (1.0, 0.0, INTEREST, "durable", "estimate", "none"),
        }
    if kind == "Onion":
        return {
            "Farm ventilated storage": (10.0, 5.0, INTEREST, "onion", "DOGR", "estimate"),
            "Well-managed storage": (5.66, 15.0, INTEREST, "onion_managed", "NHRDF", "estimate"),
            "Cold storage": (1.25, 50.0, INTEREST, "controlled", "DOGR", "estimate"),
        }
    if kind == "Potato":
        return {
            "Cold storage": (1.0, 30.0, INTEREST, "controlled", "estimate", "estimate"),
            "Farm heap": (6.0, 0.0, INTEREST, "onion", "estimate", "none"),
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


KINDS = {
    "durable": m_durable,
    "warehouse": lambda t, rh: 1.0 + 0.5 * (m_durable(t, rh) - 1.0),        # fumigated, raised floors: half the effect
    "onion": m_onion,
    "onion_managed": lambda t, rh: 1.0 + 0.5 * (m_onion(t, rh) - 1.0),
    "controlled": lambda t, rh: 1.0,                                         # cold store: weather does not matter
}
