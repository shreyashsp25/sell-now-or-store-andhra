"""Minimum Support Prices (Rs per quintal) announced by the Government of India, with the marketing season they apply to.

Sources (checked 16 Dec 2026):
  Kharif marketing season 2025-26 (Oct 2025 - Sep 2026): DES MSP statement, 12 Dec 2025 (desagri.gov.in)
  Kharif marketing season 2026-27 (Oct 2026 - Sep 2027): Cabinet decision of 13 May 2026 (PIB / DD News)
  Rabi marketing season 2026-27 (Apr 2026 - Mar 2027): Cabinet decision of 1 Oct 2025 (PIB)
  Rabi marketing season 2027-28 (Apr 2027 - Mar 2028): Cabinet decision of 30 Sep 2026 (PIB / DD News)

Update once a year: add the new season's prices below when the Cabinet announces them (kharif in May-June,
rabi in September-October). The app shows the MSP of the season that covers the chosen date; if a season is
missing it shows nothing rather than an old number, and the daily health check warns 30 days before the last
season listed runs out (pipeline/health_check.py).
"""
KMS_2025 = ("2025-10-01", "2026-09-30", "Kharif 2025-26")
KMS_2026 = ("2026-10-01", "2027-09-30", "Kharif 2026-27")
RMS_2026 = ("2026-04-01", "2027-03-31", "Rabi 2026-27")
RMS_2027 = ("2027-04-01", "2028-03-31", "Rabi 2027-28")

# app crop -> list of (from, to, season, MSP, note)
MSP = {
    "Paddy": [(*KMS_2025, 2369, "Common"), (*KMS_2026, 2441, "Common")],
    "Paddy (Fine)": [(*KMS_2025, 2389, "Grade A"), (*KMS_2026, 2461, "Grade A")],
    "Jowar": [(*KMS_2025, 3699, "Hybrid"), (*KMS_2026, 4023, "Hybrid")],
    "Bajra": [(*KMS_2025, 2775, ""), (*KMS_2026, 2900, "")],
    "Ragi": [(*KMS_2025, 4886, ""), (*KMS_2026, 5205, "")],
    "Maize": [(*KMS_2025, 2400, ""), (*KMS_2026, 2410, "")],
    "Red Gram": [(*KMS_2025, 8000, ""), (*KMS_2026, 8450, "")],
    "Green Gram": [(*KMS_2025, 8768, ""), (*KMS_2026, 8780, "")],
    "Black Gram": [(*KMS_2025, 7800, ""), (*KMS_2026, 8200, "")],
    "Cotton": [(*KMS_2025, 7710, "Medium staple"), (*KMS_2026, 8267, "Medium staple")],
    "Groundnut": [(*KMS_2025, 7263, "In shell"), (*KMS_2026, 7517, "In shell")],
    "Sunflower": [(*KMS_2025, 7721, ""), (*KMS_2026, 8343, "")],
    "Soyabean": [(*KMS_2025, 5328, "Yellow"), (*KMS_2026, 5708, "Yellow")],
    "Sesame": [(*KMS_2025, 9846, ""), (*KMS_2026, 10346, "")],
    "Niger Seed": [(*KMS_2025, 9537, ""), (*KMS_2026, 10052, "")],
    "Wheat": [(*RMS_2026, 2585, ""), (*RMS_2027, 2610, "")],
    "Bengal Gram": [(*RMS_2026, 5875, ""), (*RMS_2027, 5958, "")],
    "Mustard": [(*RMS_2026, 6200, ""), (*RMS_2027, 6613, "")],
    "Safflower": [(*RMS_2026, 6540, ""), (*RMS_2027, 7215, "")],
}


def as_json():
    return {crop: [{"from": a, "to": b, "season": s, "msp": p, "note": n} for a, b, s, p, n in rows]
            for crop, rows in MSP.items()}


def last_day():
    return max(b for rows in MSP.values() for _, b, _, _, _ in rows)
