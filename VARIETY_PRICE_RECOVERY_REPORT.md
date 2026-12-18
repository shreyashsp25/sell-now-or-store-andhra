# Variety price recovery report (Part 3.5B)

18 Dec 2026, from database queries.

- Per-entry tables:
  - `reports/rice_catalogue_entries.csv`: all 103 Rice entries.
  - `reports/matrix_commodity_variety.csv`: all 743 catalogue entries.

## 1. The ₹6,000 Rice screen, traced

**Original record.** The only Rice quote in the Visakhapatnam district comes from Agmarknet via data.gov.in:
- Visakhapatnam APMC, commodity "Rice", variety "B P T", grade "Grade Range-1", Rs/quintal.
- min = max = modal = 6,000 on 18 Dec (and on every day from 7 to 18 Dec).
- It has 141 reports since 22 Jul 2026, with 9 different prices.

**How the screen got its three lines:**
- "BPT 5204 ₹6,000": "B P T" is a catalogue spelling of BPT 5204, so this is the median of that one record. It is a genuine variety quote.
- "All varieties ₹6,000": the district median of all Rice records that day. That was the same single record, so the same number is correct.
- "Variety not named by the mandi ₹6,000": the unnamed group in Andhra contains Tadikonda APMC's "Other / Grade Range-1" reports (7 reports, 29 Oct–21 Nov 2026, 5 different prices). Its last price, 6,000 on 21 Nov, fits the screen, but the screenshot's date is unknown, so this is the likely source, not a confirmed one.

**Verdict:**
- No generic price was assigned to BPT 5204.
- No record was reused across varieties.
- The equal numbers come from Visakhapatnam reporting one Rice quote, at a flat ₹6,000.

**Now:** level A ("today's price in your mandi / district") for BPT 5204 in Visakhapatnam. The "all varieties" line is shown only separately, labelled "not this variety".

## 2. 103 catalogue entries vs "102 without a price"

- The Rice catalogue has **103** entries.
- The screen showed "All varieties" (not an entry), BPT 5204 (an entry, priced) and "Variety not named by the mandi" (a computed group, not an entry).
- So **102 = 103 − BPT 5204**. The 3.5A figure "2 priced in 30 days" counted BPT 5204 plus the unnamed group.

## 3. Rice: before and after

| Measure | Before 3.5B | After |
|---|---|---|
| Rice archive summary rows in the database | 0 | **596** (all of them; 105 variety names) |
| Rice entries the coverage knew about | 6 | 104 keys (103 entries + unnamed) |
| Entries with today's price | 1 | 1 (BPT 5204; no other Andhra mandi reported a named Rice variety today) |
| …within 7 / 30 days | 1 / 1 | 1 / 1 |
| …live price older than 30 days | — | 5 (Sona Masuri 29 Oct, Boiled 15 Oct, Common 5 Oct, ADT 39 23 Jul, Other) |
| Historical-only (last Andhra quote 2003–2019) | shown as "not found" (93) | **97**, each with its last date, market and price (level F, labelled old) |
| With a neighbouring-state price (30 days) | 10 | 10 |
| No observation at all | 93 "not found" | **0** |

Per-entry columns in the CSV:
- label;
- kind (classification);
- canonical key;
- verified aliases;
- counts for today, 7 days, 30 days and live;
- last live date, price and market;
- archive observations, last archive date, price and market;
- neighbouring-state date, market and price;
- recovery status;
- action;
- remaining limitation.

What the 103 Rice entries are (from the kinds):
- 38 cultivars;
- 26 product forms (raw / boiled / sela);
- 14 unresolved;
- 13 brands (Basmati trade names);
- 9 commercial classes;
- 2 local;
- 1 grade.

Most come from Visakhapatnam's wholesale rice reports of 2003–2017. **Remaining limitation:** no Andhra mandi has reported them since, so none can have a current local price. They stay searchable and show their last price with its date.

## 4. All commodities (743 active catalogue entries)

| Measure | Before (snapshot 18 Dec, 22:20 IST) | After (23:00 IST) |
|---|---|---|
| Entries with any price history in the coverage | 621 keys | 864 keys (incl. computed groups) |
| Recovery status: current (Andhra report ≤ 7 days) | 0 (stale, never refreshed) | 120 |
| …nearby state price only | 134 | 89 |
| …last price only (historical) | 0 | 536 |
| …not found | 608 | **21** |
| Entries with today's / 7-day / 30-day / 90-day / 365-day price | — | 85 / 97 / 108 / 129 / 152 |
| Historical only | — | 568 |
| Neighbouring-state reference (30 days) | — | 136 |
| No observation in any source | — | 23 (21 without any reference) |
| Entries with ≥ 104 observations (ML-eligible count) | — | 241 |

## 5. Classification of the 323 "unresolved" labels

- **218** classified by explicit, reviewable rules:
  - generic (commodity name only): 27;
  - grade / sort: 25 more;
  - product form: 32 more;
  - seed class (hybrid / HYV / desi): 12;
  - season: 2;
  - regional trade name: 45;
  - size / colour: 5;
  - coded cultivar: 26;
  - named local variety: 44.

  All have `needs_review = true` and `kind_basis` names the rule. Coded or named varieties say "not checked against a release notice".
- **105** remain unresolved. Their basis records what was checked: the Agmarknet 2.0 official variety list (listed / not listed) and ANGRAU paddy releases.
- **New kinds:** hybrid_class, regional, season, generic. The app folds them with the other market labels.

## 6. Identity resolution

- `variety_aliases` (849 rows) records for every mapping: label, canonical key, basis (exact / spelling / verified_synonym / fuzzy_candidate / admin), source, URL, confidence, status, effective date, reviewer. Changes are logged to change_history.
- **Verified:** BPT 5204 = Samba Mahsuri = BPT-5204 = BPT5204 (ANGRAU: Samba Mahsuri (BPT 5204), released 1986).
- **Kept apart:** Sona Mahsuri = BPT 3291 (ANGRAU, 1982), a different cultivar. Sona Masoori / Sona Masoorie are recorded as trade spellings of Sona Mahsuri (medium confidence).
- **In review:** Agmarknet's bare "Sona" stays mapped as in 3.5A, but is in the review queue as ambiguous.
- **Fuzzy matches** (pg_trgm, similarity ≥ 0.55, same crop, cultivar kinds only) are review candidates only: 4 found, none merged.
- **Reprocessing:** an admin approval triggers it immediately. The alias joins the catalogue, discovered names are marked mapped, and neighbouring-state rows get the new key; the coverage rebuild regroups everything else.
- **Unnamed quotes** ("Other", "General", blank, the commodity name) stay in the unnamed group and are never assigned to a variety.
