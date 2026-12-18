# Part 3.5C checkpoint

Started 18 Dec 2026, 23:55 IST. 3.5B commits 7abe993 and 9fb7195 are preserved.

## Milestones
- [x] 3.5C.1 Review earlier private-source findings: registry rows 21, 23, 27–30; benchmark §3.
- [x] 3.5C.2–6 Web research (private sites, Telugu media, messaging, crop-specific buyers). Telegram/WhatsApp: not joined (rule).
- [x] 3.5C.7 Independence and licensing evaluation (robots.txt and one page per site, 18 Dec 23:58 IST).
- [x] 3.5C.8 Price discovery pilot (10 commodities): PRIVATE_SOURCE_PILOT_RESULTS.md.
- [x] 3.5C.9 Connector implementation: ChilliYard (internal only). Others blocked / not permitted / redistributors.
- [x] 3.5C.10 Verification framework: DATA_PROVIDER_ACCESS_PLAN.md §3.
- [x] 3.5C.11 Reliability corrections: stale history fixed; backfill, storage, jobs, locations, varieties, catalogue measured (CURRENT_PRICE_COVERAGE_AUDIT.md).
- [ ] 3.5C.12 Tests, reports (6) done locally; push and live check pending.

## Database changes (migrations)
private_observations_chilliyard, chilliyard_parser_fix, chilliyard_parser_fix2, private_sources_pilot_3_5c
(file: supabase/private_sources.sql). One wrong ChilliYard test row (parser defect) deleted; no other rows changed.
