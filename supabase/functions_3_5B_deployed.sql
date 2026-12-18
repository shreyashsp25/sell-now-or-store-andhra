-- Part 3.5B: functions exactly as deployed (read back from the database, 18 Dec 2026 23:15 IST).
-- Authoritative versions; the other 3.5B files show how they were introduced.

CREATE OR REPLACE FUNCTION private.classify_unresolved()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions'
AS $function$
declare n int;
begin
  with c as (
    select cv.crop, cv.key, cv.name_en nm, lower(cv.name_en) l, lower(regexp_replace(cv.crop, '\s+', '', 'g')) lc from public.crop_varieties cv
    where cv.active and cv.kind = 'unresolved' and coalesce(cv.kind_basis, '') <> 'admin'),
  r as (select crop, key, case
      when regexp_replace(l, '[^a-z]', '', 'g') in (lc, lc || 's') or similarity(regexp_replace(l, '[^a-z]', '', 'g'), lc) >= 0.5
        or l ~ '^(pine apple|pomogranate|ajwan|raddish|water melon|cucumbar|yam|green chilly|peas wet|ground nut seed|groundnut \(split\)|caster|masoor gola|moath dal|karbhuja|snakeguard|ridgeguard \(tori\)|soyabeen|seethaphal|chilly capsicum|arhar dal \(tur\)|bengal gram \(split\)|cashew kernnel|cashewnut|green gram|banana - green)$'
        then 'generic|commodity name used as variety (spelling of the commodity)'
      when l ~ '(^|\s)(1st|2nd|i|ii|iii)\s*sort|^grade\s*-?\s*i+|f\.?a\.?q|^n\.?q\.?$|^average$|^superior|^ordinary|medium fine|old (fine|medium)|fine variety|^small - i$|^mota'
        then 'grade|sort / grade wording'
      when l ~ 'ginned|unginned|kernel|shelled|with shell|without shell|\(split\)|\bsplit\b|^root$|unbleached|crushing|^chips$|^seed$|cattle feed|poultry feed|organic|selas|\braw\b|boiled|white rice|dal\b'
        then 'product_form|processing stage or product form in the label'
      when l ~ '^h\.?y\.?v|hybrid|^deshi$|^desi|^jawari|^local$|white local'
        then 'hybrid_class|seed class (hybrid / HYV / desi / local), not one cultivar'
      when l ~ '^(rabi|mungari|kharif)$' then 'season|season name, not a cultivar'
      when l ~ '(bellary|beelary|nasik|pune|puna|bombay|bangalore|madras|hyderabad|bidar|gadag|gulbarga|jalgaon|khamgaon|akola|rajkot|erode|rajmundhry|nizamabad|haldwani|shimla|kasmir|hosur|mangalore|assam|burma|imported|mp |mexican|rajasthani|bijapur|dehradun|madurai|coorg|hassan|adoni|american|bengal|tripur|malka|u\.p\.|bhopal|chincholi|sankeswara|jalagan)'
        then 'regional|trade origin / regional market category'
      when l ~ '^(round|round/long|pole|small|big|bold|white|red|green|black)\b|extra bold|kabul (small|extra)|seedless|sup$'
        then 'size_colour|size / colour / shape wording'
      when nm ~ '^(I\.?\s?R\.?\s?\d+|C\.?O\.?\s?\d+|VRI\s*-?\s*\d|Kadiri-?\d|Pratap-?\d|Punjab Sathi|Kufri|A\.?K\.?\s?\d|A\.C\.\s?\d|LRA|lra|MCU|G\.\s?I\.\s?\d|B\.C\.P\.|B\.A\.M\.|C - \d|G\. R\. \d|Lok\s*-?\s*\d|Hanuman|DIGVIJAY|Halubbulu|Ratnachudi|Rajkot T-9|\d{3,4}\b)'
        then 'cultivar|variety code in the name (not checked against a release notice)'
      when l ~ '^(chausa|dusheri|hapus|keshar|langra|malgoa|surkha|saroli|badshah|chandermukhi|sinduri|elakki bale|pachha bale|champa|harichal|besrai|intan|jaganath|annapoorna|kavya|jawahar|shakti|sujatha|jayadhar|jayalakshmi|laxmi|krishna|kiran|kuber|navjot|prakash|paras|pearl|renuka|annigeri|nagpuri|rich red|sankar|arkasheela|jambu|kesari)'
        then 'local|named variety in public references (not checked against a release notice)'
      end rule
    from c)
  update public.crop_varieties cv set kind = split_part(r.rule, '|', 1), kind_basis = 'rule 3.5B: ' || split_part(r.rule, '|', 2),
         needs_review = true, updated_at = now()
  from r where r.rule is not null and cv.crop = r.crop and cv.key = r.key;
  get diagnostics n = row_count;
  update public.crop_varieties cv set kind_basis = 'unresolved after 3.5B: no rule matched; checked against Agmarknet 2.0 official variety list ('
         || case when exists (select 1 from public.source_varieties sv where lower(sv.name) = lower(cv.name_en)) then 'listed' else 'not listed' end
         || ') and ANGRAU paddy releases'
  where cv.active and cv.kind = 'unresolved' and coalesce(cv.kind_basis, '') <> 'admin';
  return n;
end $function$
;

CREATE OR REPLACE FUNCTION private.geo_step()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare m record; rid bigint;
begin
  select k.id, k.name into m from public.markets k
   where k.kind in ('yard', 'sub_yard') and k.district_lgd is not null and not exists (select 1 from private.geo_attempts a where a.market_id = k.id)
   order by k.enam desc nulls last, k.last_seen desc nulls last limit 1;
  if m.id is null then return; end if;
  insert into private.geo_attempts (market_id) values (m.id);
  select net.http_get(url := 'https://nominatim.openstreetmap.org/search',
    params := jsonb_build_object('q', regexp_replace(m.name, '\s*\(.*\)', '', 'g') || ' market yard', 'format', 'jsonv2',
                                 'limit', '5', 'addressdetails', '1', 'countrycodes', 'in'),
    headers := jsonb_build_object('User-Agent', 'MandiDeskAP/1.0 (+https://github.com/shreyashsp25/sell-now-or-store-andhra)'),
    timeout_milliseconds := 30000) into rid;
  insert into private.fetch_queue (request_id, kind, day, ref) values (rid, 'geo', current_date, m.id);
end $function$
;

CREATE OR REPLACE FUNCTION private.ingest_agm2_catalogue(body jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare j jsonb := body->'data'; n int; p text := 'agmarknet2_catalogue';
begin
  if j is null or j->'market_data' is null then raise exception 'schema change: no data.market_data'; end if;
  create temp table if not exists _st (id int, name text) on commit drop;
  create temp table if not exists _di (id int, state_id int, name text) on commit drop;
  delete from _st; delete from _di;
  insert into _st select (x->>'state_id')::int, x->>'state_name' from jsonb_array_elements(j->'state_data') x;
  insert into _di select (x->>'id')::int, (x->>'state_id')::int, x->>'district_name' from jsonb_array_elements(j->'district_data') x;
  insert into public.source_markets as t (provider_id, source_id, state, district, name)
  select p, x->>'id', s.name, d.name, regexp_replace(trim(x->>'mkt_name'), '\s+', ' ', 'g')
  from jsonb_array_elements(j->'market_data') x
  left join _st s on s.id = (x->>'state_id')::int left join _di d on d.id = (x->>'district_id')::int
  where x->>'state_id' is not null
  on conflict (provider_id, source_id) do update set state = excluded.state, district = excluded.district, name = excluded.name, last_seen = now();
  get diagnostics n = row_count;
  perform private.ingest_agm2_commodities(j, p);
  insert into public.source_varieties as t (provider_id, source_id, name, commodity_ids)
  select p, x->>'id', x->>'variety_name',
         case jsonb_typeof(x->'cmdt_id') when 'array' then array(select jsonb_array_elements_text(x->'cmdt_id')::int)
                                         when 'number' then array[(x->>'cmdt_id')::int] end
  from jsonb_array_elements(j->'variety_data') x where (x->>'id')::int < 100000 and x->>'variety_name' is not null
  on conflict (provider_id, source_id) do update set name = excluded.name, commodity_ids = excluded.commodity_ids, last_seen = now();
  insert into public.source_grades as t (provider_id, source_id, name, commodity_ids)
  select p, x->>'grade_id', x->>'grade_name',
         case jsonb_typeof(x->'cmdt_id') when 'array' then array(select jsonb_array_elements_text(x->'cmdt_id')::int)
                                         when 'number' then array[(x->>'cmdt_id')::int] end
  from jsonb_array_elements(j->'grade_data') x where (x->>'grade_id')::int < 100000 and x->>'grade_name' is not null
  on conflict (provider_id, source_id) do update set name = excluded.name, commodity_ids = excluded.commodity_ids, last_seen = now();
  update public.source_markets sm set
    market_id = coalesce(public.market_id_of(sm.name, sm.district), sm.market_id),
    district_lgd = (select g.lgd_code from public.geo_districts g where lower(g.name) = lower(sm.district)
                    union all select a.district_lgd from public.geo_district_aliases a where lower(a.alias) = lower(sm.district) and a.district_lgd is not null
                    limit 1),
    match_basis = case when public.market_id_of(sm.name, sm.district) is not null then 'market_alias' else 'unmatched' end
  where sm.provider_id = p and sm.state = 'Andhra Pradesh';
  insert into public.master_review as r (kind, value, detail)
  select 'market_district_conflict', sm.market_id,
         jsonb_build_object('market', sm.name, 'agmarknet2_district', sm.district, 'agmarknet2_lgd', sm.district_lgd, 'directory_lgd', m.district_lgd)
  from public.source_markets sm join public.markets m on m.id = sm.market_id
  where sm.provider_id = p and sm.state = 'Andhra Pradesh' and sm.district_lgd is not null and m.district_lgd is not null
    and m.district_lgd <> sm.district_lgd
  on conflict do nothing;
  insert into public.master_review as r (kind, value, detail)
  select 'catalogue_market_missing', sm.source_id, jsonb_build_object('market', sm.name, 'district', sm.district, 'lgd', sm.district_lgd)
  from public.source_markets sm where sm.provider_id = p and sm.state = 'Andhra Pradesh' and sm.market_id is null
  on conflict do nothing;
  return n;
end $function$
;

CREATE OR REPLACE FUNCTION private.ingest_agm2_commodities(j jsonb, p text)
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
  with g as (select (y->>'id') gid, y->>'cmdt_grp_name' gname from jsonb_array_elements(j->'cmdt_group_data') y),
  c as (select coalesce(e->>'cmdt_id', e->>'id') cid, e->>'cmdt_name' cname, e->>'cmdt_group_id' cg from jsonb_array_elements(j->'cmdt_data') e),
  ins as (
    insert into public.source_commodities as t (provider_id, source_id, name, group_name)
    select p, c.cid, c.cname, g.gname from c left join g on g.gid = c.cg where c.cid is not null and c.cname is not null
    on conflict (provider_id, source_id) do update set name = excluded.name, group_name = excluded.group_name, last_seen = now()
    returning 1)
  select count(*)::int from ins;
$function$
;

CREATE OR REPLACE FUNCTION private.ingest_archive_summary(body jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare expected int := (body->>'count')::int; got int; stored int;
begin
  if body->'rows' is null or expected is null then raise exception 'schema change: archive_summary.json has no rows/count'; end if;
  got := jsonb_array_length(body->'rows');
  if got <> expected then
    insert into private.import_log(what, expected, stored, ok, note) values ('archive_summary', expected, got, false, 'file truncated');
    raise exception 'archive summary truncated: % of % rows', got, expected;
  end if;
  insert into public.price_history_summary as t (commodity, variety, grade, district, market, crop, n_obs, n_weeks, first_date, last_date,
                                                 last_min, last_max, last_modal, commodity_code, imported_at)
  select r->>0, r->>1, r->>2, r->>3, r->>4, r->>5, (r->>6)::int, (r->>7)::int, (r->>8)::date, (r->>9)::date,
         (r->>10)::numeric, (r->>11)::numeric, (r->>12)::numeric, (r->>13)::int, now()
  from jsonb_array_elements(body->'rows') r
  on conflict (provider_id, commodity, variety, grade, district, market) do update set
    crop = excluded.crop, n_obs = excluded.n_obs, n_weeks = excluded.n_weeks, first_date = excluded.first_date, last_date = excluded.last_date,
    last_min = excluded.last_min, last_max = excluded.last_max, last_modal = excluded.last_modal, commodity_code = excluded.commodity_code,
    imported_at = now();
  select count(*) into stored from public.price_history_summary where provider_id = 'agmarknet_archive';
  insert into private.import_log(what, expected, stored, ok, note) values ('archive_summary', expected, stored, stored >= expected, null);
  if stored < expected then raise exception 'archive summary: stored % of %', stored, expected; end if;
  -- the per-variety archive table the coverage uses is rebuilt from the full summary (derived data; same transaction)
  delete from public.variety_archive where true;
  insert into public.variety_archive (crop, variety, district, market, n_obs, first_date, last_date, n_weeks, last_modal)
  select crop, variety, district, market, sum(n_obs)::int, min(first_date), max(last_date), max(n_weeks),
         (array_agg(last_modal order by last_date desc, n_obs desc))[1]
  from public.price_history_summary where provider_id = 'agmarknet_archive' and crop is not null
  group by crop, variety, district, market;
  perform private.refresh_coverage();
  return stored;
end $function$
;

CREATE OR REPLACE FUNCTION private.ingest_geo(body jsonb, mid text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions'
AS $function$
declare n int; nm text := (select lower(regexp_replace(name, '\s*\(.*\)|\s+(apmc|amc|rbz.*)$', '', 'gi')) from public.markets where id = mid);
begin
  -- keep a result only if it lies in Andhra AND its own town / village / mandal / district name matches the market
  -- ("Guntur market yard" returns Tenali's yard: rejected because Tenali is not Guntur)
  insert into public.market_locations (market_id, source, lat, lon, precision, osm_type, osm_id, osm_class, osm_kind, display_name, postcode, confidence)
  select mid, 'osm_nominatim', (x->>'lat')::numeric, (x->>'lon')::numeric,
         case when x->>'type' = 'marketplace' or x->>'name' ~* '(market|yard|a\.?m\.?c|mandi|marketing)' then 'approximate_market_area'
              else 'town_centroid' end,
         x->>'osm_type', (x->>'osm_id')::bigint, x->>'category', x->>'type', x->>'display_name', x->'address'->>'postcode',
         case when x->>'type' = 'marketplace' or x->>'name' ~* '(market|yard|a\.?m\.?c|mandi|marketing)' then 'medium' else 'low' end
  from jsonb_array_elements(body) x
  where x->>'display_name' ilike '%Andhra Pradesh%'
    and greatest(similarity(nm, lower(coalesce(x->'address'->>'town', ''))), similarity(nm, lower(coalesce(x->'address'->>'city', ''))),
                 similarity(nm, lower(coalesce(x->'address'->>'village', ''))), similarity(nm, lower(coalesce(x->'address'->>'suburb', ''))),
                 similarity(nm, lower(coalesce(x->'address'->>'county', ''))), similarity(nm, lower(coalesce(x->'address'->>'city_district', '')))) >= 0.5
  on conflict (market_id, source, osm_type, osm_id) do nothing;
  get diagnostics n = row_count;
  update private.geo_attempts set results = n where market_id = mid;
  insert into public.master_review (kind, value, detail)
  select 'market_location', mid, jsonb_build_object('candidates', n, 'best', (select precision from public.market_locations where market_id = mid order by precision = 'approximate_market_area' desc limit 1))
  where n > 0 on conflict do nothing;
  return n;
end $function$
;

CREATE OR REPLACE FUNCTION private.market_location_apply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if new.status = 'verified' and old.status is distinct from 'verified' then
    new.verified_by := auth.uid(); new.verified_at := now();
    if new.precision in ('verified_entrance', 'verified_premises', 'approximate_market_area') then
      update public.markets set lat = new.lat, lon = new.lon, location_precision = new.precision,
             location_source = new.source || ' ' || coalesce(new.osm_type || '/' || new.osm_id, ''), verified_at = now()
       where id = new.market_id;
    end if;
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.price_report_checks()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare med numeric; d bigint;
begin
  select id into d from public.price_reports p
   where p.user_id = new.user_id and p.crop = new.crop and coalesce(p.market, '') = coalesce(new.market, '')
     and p.report_date = new.report_date and p.price_rs_q = new.price_rs_q and p.id <> coalesce(new.id, -1)
   limit 1;
  new.dup_of := d;
  select percentile_cont(0.5) within group (order by modal_price) into med
    from public.mandi_prices where crop = new.crop and arrival_date between new.report_date - 14 and new.report_date and modal_price > 0;
  new.suspicious_reason := concat_ws('; ',
    case when d is not null then 'same report already sent (#' || d || ')' end,
    case when med is not null and (new.price_rs_q > 2.5 * med or new.price_rs_q < 0.4 * med)
         then 'far from Andhra mandi median ' || round(med) || ' Rs/q' end,
    case when new.net_received_rs is not null and new.quantity is not null and new.net_received_rs < 0 then 'negative amount' end,
    case when new.report_date > current_date then 'date in the future' end);
  if new.suspicious_reason = '' then new.suspicious_reason := null; end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.price_report_retention()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare n int;
begin
  update public.price_reports set user_id = null, receipt_path = null, note = null
   where retention_until < current_date and (user_id is not null or receipt_path is not null);
  get diagnostics n = row_count; return n;
end $function$
;

CREATE OR REPLACE FUNCTION private.process_responses()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare q record; body jsonb; prov text; res text; ms int;
        recv int; val int; dist int; ins int; upd int; need_refresh boolean := false;
begin
  for q in select f.*, h.status_code, h.content, h.timed_out, h.error_msg, h.created as resp_at
           from private.fetch_queue f left join net._http_response h on h.id = f.request_id
           order by f.created_at loop
    prov := case q.kind when 'agm2_catalogue' then 'agmarknet2_catalogue' when 'archive_import' then 'agmarknet_archive'
                        when 'discover' then 'agmarknet_datagov_allindia' else 'agmarknet_datagov' end;
    res := case when q.kind in ('current', 'discover') then '9ef84268-d588-465a-a308-a864a43d0070'
                when q.kind in ('history', 'hist10') then '35985678-0d79-46b4-9ed6-6f13308a1d24' end;
    if q.status_code is null and q.error_msg is null and coalesce(q.timed_out, false) = false then
      if q.created_at < now() - interval '15 minutes' then
        insert into private.fetch_log(kind, day, status, error, provider_id) values (q.kind, q.day, null, 'no response', prov);
        perform private.mark_day_failed(q.kind, q.day, null);
        delete from private.fetch_queue where request_id = q.request_id;
      end if;
      continue;
    end if;
    ms := greatest(0, (extract(epoch from (q.resp_at - q.created_at)) * 1000)::int);
    recv := null; val := null; dist := null; ins := 0; upd := 0;
    begin
      if q.status_code = 200 and left(ltrim(coalesce(q.content, '')), 1) not in ('{', '[') then
        raise exception 'unexpected non-JSON response: %', left(regexp_replace(q.content, '\s+', ' ', 'g'), 80);
      end if;
      if q.status_code = 200 and q.kind = 'discover' then
        ins := private.ingest_discovery(q.content::jsonb);
        insert into private.fetch_log(kind, day, status, rows, provider_id, response_ms) values (q.kind, current_date, 200, ins, prov, ms);
      elsif q.status_code = 200 and q.kind = 'agm2_catalogue' then
        ins := private.ingest_agm2_catalogue(q.content::jsonb);
        insert into private.fetch_log(kind, day, status, rows, received, provider_id, response_ms) values (q.kind, q.day, 200, ins, ins, prov, ms);
      elsif q.status_code = 200 and q.kind = 'geo' then
        ins := private.ingest_geo(q.content::jsonb, q.ref);
        insert into private.fetch_log(kind, day, status, rows, received, provider_id, response_ms) values (q.kind, q.day, 200, ins, ins, 'osm_nominatim', ms);
      elsif q.status_code = 200 and q.kind = 'archive_import' then
        ins := private.ingest_archive_summary(q.content::jsonb);
        insert into private.fetch_log(kind, day, status, rows, received, provider_id, response_ms) values (q.kind, q.day, 200, ins, ins, prov, ms);
      elsif q.status_code = 200 then
        body := q.content::jsonb;
        if not (body ? 'records') then raise exception 'schema change: no "records" field'; end if;
        recv := jsonb_array_length(body->'records');
        if q.kind in ('current', 'history') then
          insert into private.source_records as s (provider_id, resource, rec_hash, rec)
          select prov, res, md5(x::text), x from jsonb_array_elements(body->'records') x
          on conflict (provider_id, rec_hash) do update set last_seen = now();
        end if;
        create temp table if not exists _rows (d date, di text, mk text, cm text, cc int, va text, gr text, mn numeric, mx numeric, md numeric) on commit drop;
        delete from _rows;
        insert into _rows
        select to_date(coalesce(x->>'arrival_date', x->>'Arrival_Date'), 'DD/MM/YYYY'),
               trim(coalesce(x->>'district', x->>'District')),
               trim(regexp_replace(coalesce(x->>'market', x->>'Market'), '\s+', ' ', 'g')),
               trim(coalesce(x->>'commodity', x->>'Commodity')),
               nullif(coalesce(x->>'commodity_code', x->>'Commodity_Code'), '')::int,
               coalesce(trim(coalesce(x->>'variety', x->>'Variety')), ''),
               coalesce(trim(coalesce(x->>'grade', x->>'Grade')), ''),
               nullif(coalesce(x->>'min_price', x->>'Min_Price'), '')::numeric,
               nullif(coalesce(x->>'max_price', x->>'Max_Price'), '')::numeric,
               nullif(coalesce(x->>'modal_price', x->>'Modal_Price'), '')::numeric
        from jsonb_array_elements(body->'records') x;
        delete from _rows where d is null or mk is null or cm is null or md is null or md <= 0 or d > current_date + 1;
        select count(*), count(distinct (d, mk, cm, va, gr)) into val, dist from _rows;
        with up as (
          insert into public.mandi_prices as m (arrival_date, district, market, commodity, commodity_code, variety, grade,
                                                min_price, max_price, modal_price, crop, fetched_at, provider_id, source_resource, validation)
          select distinct on (d, mk, cm, va, gr) d, di, mk, cm, cc, va, gr, mn, mx, md, public.crop_of(cm, cc), now(), prov, res,
                 case when mn is not null and mx is not null and (mn > md or md > mx) then 'min_modal_max_order' else 'ok' end
          from _rows order by d, mk, cm, va, gr, di desc
          on conflict (arrival_date, market, commodity, variety, grade) do update
            set min_price = excluded.min_price, max_price = excluded.max_price, modal_price = excluded.modal_price,
                district = excluded.district, crop = excluded.crop, fetched_at = now(), validation = excluded.validation,
                source_resource = coalesce(m.source_resource, excluded.source_resource)
            where (m.min_price, m.max_price, m.modal_price, m.district) is distinct from
                  (excluded.min_price, excluded.max_price, excluded.modal_price, excluded.district)
          returning (xmax = 0) as is_new)
        select count(*) filter (where is_new), count(*) filter (where not is_new) into ins, upd from up;
        insert into private.fetch_log(kind, day, status, rows, provider_id, received, valid, inserted, updated, rejected, duplicates, response_ms)
          values (q.kind, q.day, 200, ins + upd, prov, recv, val, ins, upd, recv - val, val - dist, ms);
        if q.kind in ('current', 'history') and ins + upd > 0 then need_refresh := true; end if;
        if q.kind = 'history' then
          update private.backfill_days set status = 'done', rows = dist, updated_at = now() where day = q.day;
        elsif q.kind = 'hist10' then
          update private.history_days set status = 'done', rows = dist, received = recv, updated_at = now() where day = q.day;
        end if;
        insert into public.discovered_names as t (kind, state, commodity, variety, crop, first_seen, last_seen, n)
        select 'variety', 'Andhra Pradesh', r.cm, r.va, public.crop_of(r.cm, r.cc), min(r.d), max(r.d), count(*)
        from _rows r where public.crop_of(r.cm, r.cc) is not null and public.variety_key(public.crop_of(r.cm, r.cc), r.va) like 'raw:%'
        group by r.cm, r.va, public.crop_of(r.cm, r.cc)
        on conflict (kind, state, commodity, variety) do update set last_seen = greatest(t.last_seen, excluded.last_seen),
          first_seen = least(t.first_seen, excluded.first_seen), n = t.n + excluded.n;
      else
        insert into private.fetch_log(kind, day, status, error, provider_id, response_ms)
          values (q.kind, q.day, q.status_code, left(coalesce(q.error_msg, q.content, 'timed out'), 300), prov, ms);
        perform private.mark_day_failed(q.kind, q.day, q.status_code);
      end if;
    exception when others then
      insert into private.fetch_log(kind, day, status, error, provider_id, response_ms) values (q.kind, q.day, q.status_code, left(sqlerrm, 300), prov, ms);
      perform private.mark_day_failed(q.kind, q.day, q.status_code);
    end;
    delete from private.fetch_queue where request_id = q.request_id;
  end loop;
  if need_refresh then perform private.refresh_status(); end if;
end $function$
;

CREATE OR REPLACE FUNCTION private.refresh_commodity_catalogue()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare cnt int;
begin
  with ap as (
    select commodity, sum(n_obs) nn, count(distinct market) mk, min(first_date) f, max(last_date) l from public.price_history_summary group by 1
    union all
    select commodity, count(*), count(distinct market), min(arrival_date), max(arrival_date) from public.mandi_prices group by 1),
  apc as (select lower(regexp_replace(commodity, '[^A-Za-z]', '', 'g')) k, sum(nn) nn, max(mk) mk, min(f) f, max(l) l from ap group by 1),
  rp as (select lower(regexp_replace(commodity, '[^A-Za-z]', '', 'g')) k, max(arrival_date) l from public.reference_prices group by 1)
  insert into public.commodity_catalogue as t (source_id, name, group_name, app_crop, ap_obs, ap_markets, ap_first, ap_last, other_states_last, status, note, updated_at)
  select s.source_id, s.name, s.group_name, public.crop_of(s.name, null), coalesce(a.nn, 0), coalesce(a.mk, 0), a.f, a.l, r.l,
    case when public.crop_of(s.name, null) is not null then 'in_app'
         when s.group_name ~* '(live ?stock|animal|poultry|fish|forest)' or s.name ~* '\m(ox|bull|cow|goat|sheep|buffalo|calf|pigs?|fish|prawn|wood|firewood|bamboo|hide|ghee|butter|eggs?|hen|cattle)\M'
           then 'out_of_scope'
         when a.nn > 0 then 'andhra_candidate'
         else 'national_only' end,
    case when public.crop_of(s.name, null) is null and a.nn > 0 then 'Traded in Andhra (archive or live) but not an app crop: review before adding'
         when a.nn is null and r.l is not null then 'Seen only in neighbouring states' end,
    now()
  from public.source_commodities s
  left join apc a on a.k = lower(regexp_replace(s.name, '[^A-Za-z]', '', 'g'))
  left join rp r on r.k = lower(regexp_replace(s.name, '[^A-Za-z]', '', 'g'))
  where s.provider_id = 'agmarknet2_catalogue'
  on conflict (source_id) do update set name = excluded.name, group_name = excluded.group_name, app_crop = excluded.app_crop,
    ap_obs = excluded.ap_obs, ap_markets = excluded.ap_markets, ap_first = excluded.ap_first, ap_last = excluded.ap_last,
    other_states_last = excluded.other_states_last, status = excluded.status, note = excluded.note, updated_at = now();
  get diagnostics cnt = row_count; return cnt;
end $function$
;

CREATE OR REPLACE FUNCTION private.refresh_coverage()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  -- one variety_key() call per distinct (crop, spelling), not per row (the price table grows with the 10-year backfill)
  create temp table if not exists _vk (crop text, variety text, k text) on commit drop;
  delete from _vk where true;
  insert into _vk select crop, variety, public.variety_key(crop, variety) from (
    select distinct crop, variety from public.mandi_prices where crop is not null
    union select distinct crop, variety from public.variety_archive
    union select distinct crop, variety from public.variety_archive_weeks
    union select distinct crop, variety from public.reference_prices where crop is not null) x;
  update public.variety_archive_weeks w set variety_key = v.k from _vk v where v.crop = w.crop and v.variety = w.variety and w.variety_key is distinct from v.k;
  update public.reference_prices r set variety_key = v.k from _vk v where v.crop = r.crop and v.variety = r.variety and r.variety_key is distinct from v.k;
  delete from public.variety_coverage where true;
  insert into public.variety_coverage (crop, variety_key, variety_name, district, market, current_price, last_7d_obs, n_obs, n_weeks,
                                       first_date, last_date, last_modal, sources, completeness)
  select crop, k, min(variety), d, market,
         coalesce(max(last_date) >= current_date - 7, false), sum(n7)::int, sum(n)::int, sum(nw)::int,
         min(first_date), max(last_date),
         (array_agg(last_modal order by last_date desc))[1],
         array_agg(distinct src),
         round(least(1, sum(nw)::numeric / greatest(1, ((max(last_date) - min(first_date)) / 7 + 1))), 3)
  from (
    select a.crop, v.k, a.variety, coalesce(public.old_district(a.district), a.district) d, a.market,
           a.n_obs n, a.n_weeks nw, a.first_date, a.last_date, a.last_modal, 0 n7, 'Agmarknet archive 2001-2026' src
    from public.variety_archive a join _vk v on v.crop = a.crop and v.variety = a.variety
    union all
    select m.crop, v.k, m.variety, coalesce(public.old_district(m.district), m.district), m.market,
           count(*), count(distinct date_trunc('week', m.arrival_date)), min(m.arrival_date), max(m.arrival_date),
           (array_agg(m.modal_price order by m.arrival_date desc))[1],
           count(*) filter (where m.arrival_date >= current_date - 7), 'Agmarknet live feed'
    from public.mandi_prices m join _vk v on v.crop = m.crop and v.variety = m.variety
    group by m.crop, v.k, m.variety, m.district, m.market
  ) x group by crop, k, d, market;
end $function$
;

CREATE OR REPLACE FUNCTION private.refresh_status()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  -- one refresh at a time: a second caller (cron or the feed) skips; the hourly run reconciles anything skipped
  if not pg_try_advisory_xact_lock(735001) then return; end if;
  -- refresh_coverage deletes and re-inserts variety_coverage inside this one transaction: readers keep seeing the
  -- previous rows until commit, and any error rolls the whole refresh back (previous coverage kept)
  perform private.refresh_coverage();
  insert into public.recovery_state as s (crop, variety_key, status, detail, attempts, last_attempt, found_at)
  select c.crop, c.variety_key, 'current', 'Reported by Andhra mandis on ' || max(c.last_date), 0, now(), now()
  from public.variety_coverage c where 'Agmarknet live feed' = any(c.sources)
  group by c.crop, c.variety_key having max(c.last_date) >= current_date - 7
  on conflict (crop, variety_key) do update set status = 'current', detail = excluded.detail, last_attempt = now(),
    found_at = case when s.status <> 'current' then now() else s.found_at end;
  -- not reported for 7 days: "stale" (a quiet week or the season ending is normal; it is re-checked daily, not an error)
  update public.recovery_state s set status = 'stale', detail = 'Last Andhra report older than 7 days; re-checked daily', last_attempt = now()
   where s.status = 'current' and not exists (select 1 from public.variety_coverage c where c.crop = s.crop and c.variety_key = s.variety_key
     and 'Agmarknet live feed' = any(c.sources) and c.last_date >= current_date - 7);
end $function$
;

CREATE OR REPLACE FUNCTION private.variety_alias_apply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if new.status = 'verified' and (tg_op = 'INSERT' or old.status is distinct from 'verified') then
    update public.crop_varieties set aliases = aliases || new.alias, updated_at = now()
     where crop = new.crop and key = new.variety_key and not (new.alias = any(aliases));
    update public.discovered_names set status = 'mapped', resolved_as = new.variety_key
     where kind = 'variety' and crop = new.crop and variety = new.alias;
    update public.reference_prices set variety_key = new.variety_key where crop = new.crop and variety = new.alias;
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.variety_candidates()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions'
AS $function$
declare n int;
begin
  insert into public.variety_aliases as v (crop, alias, variety_key, basis, source, confidence, status)
  select d.crop, d.variety, best.key, 'fuzzy_candidate', 'pg_trgm similarity ' || round(best.sim::numeric, 2), 'low', 'candidate'
  from public.discovered_names d
  cross join lateral (
    select cv.key, max(extensions.similarity(lower(a), lower(d.variety))) sim
    from public.crop_varieties cv, unnest(cv.aliases || cv.name_en) a
    where cv.crop = d.crop and cv.active and cv.kind in ('cultivar', 'official', 'local')
    group by cv.key order by 2 desc limit 1) best
  where d.kind = 'variety' and d.status = 'new' and d.crop is not null and best.sim >= 0.55
  on conflict (crop, alias, variety_key) do nothing;
  get diagnostics n = row_count;
  insert into public.master_review (kind, value, detail)
  select 'variety_match', v.crop || '|' || v.alias, jsonb_build_object('label', v.alias, 'candidate', v.variety_key, 'basis', v.source)
  from public.variety_aliases v where v.status = 'candidate'
  on conflict do nothing;
  return n;
end $function$
;
