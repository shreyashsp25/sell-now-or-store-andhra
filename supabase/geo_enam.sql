-- Part 3.5B: e-NAM membership (official list) and market location candidates (OpenStreetMap).
-- Applied as migrations market_enam_membership and market_location_candidates (same statements).
alter table public.markets add column if not exists enam_source text;
alter table public.markets add column if not exists enam_as_of date;
alter table public.markets add column if not exists enam_confidence text;
-- Lok Sabha Unstarred Q. 1229, answered 30 Jul 2024, Annexure-V: the complete list of 33 Andhra mandis on e-NAM.
-- Matched by name within the district; "VEMURU BHATTIPROLU" -> Vemuru yard (medium confidence).
-- Other APMC yards / sub-yards: false as of that date. Rythu Bazars: e-NAM does not apply (left null = unknown).
-- (see the migration for the 33 ids)

alter table private.fetch_queue add column if not exists ref text;
alter table public.markets add column if not exists location_precision text not null default 'unknown'
  check (location_precision in ('verified_entrance', 'verified_premises', 'approximate_market_area', 'town_centroid', 'unverified', 'unknown'));
alter table public.markets add column if not exists location_source text;
-- public.market_locations: candidates (osm_nominatim), status candidate / verified / rejected; anon sees verified only;
-- private.market_location_apply(): admin verification copies lat/lon to markets (never a town centroid);
-- private.geo_step(): one Nominatim search a minute (policy: max 1/s), User-Agent set, results kept only inside Andhra;
-- private.ingest_geo(): approximate_market_area when the OSM object is a marketplace or named market/yard/AMC,
--   otherwise town_centroid (never used as a market location); each market with candidates goes to master_review.
-- cron: geo-candidates every minute until every yard was tried.

with e(id, conf) as (values ('anakapal-744-yard','high'),('anantapur-502-yard','high'),('kalianadurg-502-yard','high'),('raiadurg-502-yard','high'),
 ('guramkond-753-sub_yard','high'),('kalikir-753-yard','high'),('madanapal-753-yard','high'),('parcur-750-yard','high'),('vemur-750-yard','medium'),
 ('palamaner-503-yard','high'),('punganur-753-yard','high'),('ravulapalem-747-yard','high'),('gopalapur-505-yard','high'),('dendulur-748-yard','high'),
 ('elur-748-yard','high'),('dugiral-506-yard','high'),('guntur-506-yard','high'),('tadikond-506-yard','high'),('tenal-506-yard','high'),
 ('adon-511-yard','high'),('kurnul-511-yard','high'),('patikond-511-yard','high'),('iemiganur-511-yard','high'),('jagaiahpet-749-yard','high'),
 ('cilakaluripet-751-yard','high'),('pidugural-751-yard','high'),('satenapal-751-yard','high'),('rapur-515-yard','high'),('hindupur-754-yard','high'),
 ('icapur-519-yard','high'),('bobil-521-yard','high'),('vijianagaram-521-yard','high'),('kadap-504-yard','high'))
update public.markets m set enam = true, enam_confidence = e.conf, enam_as_of = date '2024-07-30',
  enam_source = 'Lok Sabha Unstarred Q.1229 (30 Jul 2024), Annexure-V, https://eparlib.nic.in/bitstream/123456789/2978318/1/AU1229_VFKBJD.pdf'
from e where e.id = m.id;
update public.markets set enam = false, enam_confidence = 'high', enam_as_of = date '2024-07-30',
  enam_source = 'Not in the complete Andhra e-NAM list of Lok Sabha Unstarred Q.1229 (30 Jul 2024), Annexure-V'
where kind in ('yard', 'sub_yard') and enam is null;
-- market_locations table, trigger and functions: see supabase/functions_3_5B_deployed.sql and the migration market_location_candidates.
