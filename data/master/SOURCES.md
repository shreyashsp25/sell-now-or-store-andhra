# Master data sources (read 18 Dec 2026)
- lgd_districts.json, lgd_subdistricts.json, lgd_states.json: Local Government Directory codes via the India LGD Index API
  (https://india-lgd-index-api.vercel.app, weekly mirror of lgdirectory.gov.in). 28 AP districts, 688 sub-districts (mandals).
- ap_subdistricts_lgd_pre2022.csv: LGD sub-district export (https://gist.github.com/planemad/b2195c7feb506f8436659f36da1e58af,
  exported from lgdirectory.gov.in/downloadDirectory.do before the 2022 reorganisation) - gives each mandal's pre-2022 district (13-district scheme).
- amc_list_republished.csv: AP Agricultural Marketing Department district-wise AMC contact list as republished at
  https://www.indiacustomercare.com/agricultural-marketing-department-andhra-pradesh-contact-no (copy of the department list;
  the department site market.ap.nic.in did not resolve from our environments). 191 AMCs under the 13 old districts.
  Department profile (market.ap.nic.in/Aboutus_profile.html) states 214 AMCs and 324 market yards including sub-yards.
- Agmarknet (data.gov.in) market names and reporting districts: live table mandi_prices (Apr-Dec 2026) and the
  2001-2026 archive (data/andhra_all_years_raw.parquet).
- market_places.csv (24 Dec 2026): each mandi's map point and Telugu name.
  Points: Wikidata (coordinates P625 of the item whose English label matches the mandi's town) when it agrees within
  25 km with a GeoNames point (Open-Meteo geocoding API, https://geocoding-api.open-meteo.com) whose own district
  (admin2) is the mandi's district; otherwise the district-matched GeoNames point; otherwise Wikidata within 60 km of the
  district HQ. 214 of 272 mandis have a point; the others fall back to district centres (labelled in the app).
  Telugu names: the Wikidata Telugu label (te_src = wikidata, 150); otherwise written in Telugu letters by
  telugu_names_manual.csv (te_src = manual, 107: standard spellings of well-known towns written by the app team, to be
  checked), else pipeline/telugu_letters.py for plain one-word names (te_src = translit, 2: approximate). Names made of
  initials or English landmarks (13 Rythu Bazars) keep their English name.
- district_hq_coords.json: GeoNames point of each district's HQ town (26 of 28; Open-Meteo geocoding API).
