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
