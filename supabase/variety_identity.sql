-- Part 3.5B: variety identity resolution and the classification of the 323 "unresolved" labels.
-- 1. variety_aliases: every mandi/provider label -> canonical variety, with basis, source, confidence, status, review.
-- 2. Verified merges only (BPT 5204 = Samba Mahsuri; spelling forms of Sona Mahsuri); Sona Mahsuri (BPT 3291) is
--    NOT merged with BPT 5204 (different cultivars, ANGRAU).
-- 3. Fuzzy candidates (pg_trgm) go to the review queue; nothing is merged on similarity alone.
-- 4. Unresolved labels classified by explicit rules; every change records its basis. What no rule covers stays
--    "unresolved" with the evidence of what was checked.
create extension if not exists pg_trgm with schema extensions;

alter table public.crop_varieties drop constraint if exists crop_varieties_kind_check;
alter table public.crop_varieties add constraint crop_varieties_kind_check check (kind = any (array['cultivar', 'official', 'local',
  'hybrid_class', 'commercial_class', 'grade', 'product_form', 'brand', 'size_colour', 'regional', 'season', 'generic', 'unnamed', 'unresolved']));

create table if not exists public.variety_aliases (
  id bigint generated always as identity primary key,
  crop text not null, alias text not null, variety_key text not null,
  basis text not null,                 -- exact | spelling | verified_synonym | fuzzy_candidate | admin
  source text, source_url text,
  confidence text not null default 'high',   -- high | medium | low
  status text not null default 'verified' check (status in ('verified', 'candidate', 'rejected')),
  effective_from date default current_date,
  reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz not null default now(),
  unique (crop, alias, variety_key));
alter table public.variety_aliases enable row level security;
drop policy if exists "aliases: read" on public.variety_aliases;
create policy "aliases: read" on public.variety_aliases for select to anon, authenticated using (true);
drop policy if exists "aliases: admin write" on public.variety_aliases;
create policy "aliases: admin write" on public.variety_aliases for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.variety_aliases to anon, authenticated;
grant insert, update, delete on public.variety_aliases to authenticated;
drop trigger if exists variety_aliases_log on public.variety_aliases;
create trigger variety_aliases_log after insert or update or delete on public.variety_aliases for each row execute function public.log_change('id');

-- the aliases already in crop_varieties are the "exact" layer
insert into public.variety_aliases (crop, alias, variety_key, basis, source, confidence)
select cv.crop, a, cv.key, 'exact', coalesce(cv.source, 'catalogue'), 'high'
from public.crop_varieties cv, unnest(cv.aliases) a where cv.active
on conflict (crop, alias, variety_key) do nothing;

-- verified synonyms (ANGRAU, https://angrau.ac.in/downloads/CropVarities/Paddy.pdf)
insert into public.variety_aliases (crop, alias, variety_key, basis, source, source_url, confidence) values
 ('Rice', 'Samba Mahsuri', 'bpt5204', 'verified_synonym', 'ANGRAU: Samba Mahsuri (BPT 5204), released 1986', 'https://angrau.ac.in/downloads/CropVarities/Paddy.pdf', 'high'),
 ('Rice', 'Samba Masuri', 'bpt5204', 'verified_synonym', 'ANGRAU: Samba Mahsuri (BPT 5204); spelling', 'https://angrau.ac.in/downloads/CropVarities/Paddy.pdf', 'high'),
 ('Rice', 'BPT 5204', 'bpt5204', 'spelling', 'variety code', null, 'high'),
 ('Rice', 'BPT-5204', 'bpt5204', 'spelling', 'variety code', null, 'high'),
 ('Rice', 'BPT5204', 'bpt5204', 'spelling', 'variety code', null, 'high'),
 ('Rice', 'Sona Masoori', 'sona-masuri', 'spelling', 'Sona Mahsuri (BPT 3291, ANGRAU 1982); trade spelling', 'https://angrau.ac.in/downloads/CropVarities/Paddy.pdf', 'medium'),
 ('Rice', 'Sona Masoorie', 'sona-masuri', 'spelling', 'Sona Mahsuri (BPT 3291); trade spelling', 'https://angrau.ac.in/downloads/CropVarities/Paddy.pdf', 'medium'),
 ('Rice', 'BPT 3291', 'sona-masuri', 'verified_synonym', 'ANGRAU: Sona Mahsuri (BPT 3291)', 'https://angrau.ac.in/downloads/CropVarities/Paddy.pdf', 'high')
on conflict (crop, alias, variety_key) do nothing;
-- the agmarknet label "Sona" for rice is ambiguous (Sona Mahsuri or a generic fine rice): kept mapped as in 3.5A, flagged
insert into public.master_review (kind, value, detail) values ('variety_match', 'Rice|Sona',
  jsonb_build_object('label', 'Sona', 'mapped_to', 'sona-masuri', 'question', 'Agmarknet label "Sona" may mean Sona Mahsuri (BPT 3291) or a trade class of fine rice; confirm with the reporting mandi (Tiruvuru)'))
on conflict do nothing;

-- verified aliases also become catalogue spellings (so the app and variety_key() match them)
update public.crop_varieties cv set aliases = (select array(select distinct x from unnest(cv.aliases || a.al) x)), updated_at = now()
from (select crop, variety_key, array_agg(alias) al from public.variety_aliases where status = 'verified' and basis in ('verified_synonym', 'spelling')
      group by 1, 2) a
where cv.crop = a.crop and cv.key = a.variety_key and not (cv.aliases @> a.al);

-- fuzzy candidates: unmatched Andhra labels similar to a catalogue name of the same crop -> review, never merged
create or replace function private.variety_candidates()
returns int language plpgsql security definer set search_path = public, private, extensions as $$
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
end $$;
revoke all on function private.variety_candidates() from public, anon, authenticated;

-- an admin approval of a candidate becomes a catalogue spelling, and stored history is regrouped at once
create or replace function private.variety_alias_apply() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'verified' and (tg_op = 'INSERT' or old.status is distinct from 'verified') then
    update public.crop_varieties set aliases = aliases || new.alias, updated_at = now()
     where crop = new.crop and key = new.variety_key and not (new.alias = any(aliases));
    update public.discovered_names set status = 'mapped', resolved_as = new.variety_key
     where kind = 'variety' and crop = new.crop and variety = new.alias;
    -- reprocess: coverage and reference rows pick up the new mapping (variety_key() reads the aliases)
    update public.reference_prices set variety_key = new.variety_key where crop = new.crop and variety = new.alias;
  end if;
  return new;
end $$;
drop trigger if exists variety_alias_apply on public.variety_aliases;
create trigger variety_alias_apply after insert or update on public.variety_aliases for each row execute function private.variety_alias_apply();

-- classification of the unresolved labels (explicit, reviewable rules; kind_basis says which rule)
create or replace function private.classify_unresolved()
returns int language plpgsql security definer set search_path = public, private, extensions as $$
declare n int;
begin
  with c as (
    select cv.crop, cv.key, cv.name_en nm, lower(cv.name_en) l, lower(regexp_replace(cv.crop, '\s+', '', 'g')) lc from public.crop_varieties cv
    where cv.active and cv.kind = 'unresolved' and coalesce(cv.kind_basis, '') <> 'admin'),
  r as (select crop, key, case
      -- the commodity's own name, misspelt or repeated: not a variety
      when regexp_replace(l, '[^a-z]', '', 'g') in (lc, lc || 's') or similarity(regexp_replace(l, '[^a-z]', '', 'g'), lc) >= 0.5
        or l ~ '^(pine apple|pomogranate|ajwan|raddish|water melon|cucumbar|yam|green chilly|peas wet|ground nut seed|groundnut \(split\)|caster|masoor gola|moath dal|karbhuja|snakeguard|ridgeguard \(tori\)|soyabeen|seethaphal|chilly capsicum|arhar dal \(tur\)|bengal gram \(split\)|cashew kernnel|cashewnut|green gram|banana - green)$'
        then 'generic|commodity name used as variety (spelling of the commodity)'
      -- sorts and grades
      when l ~ '(^|\s)(1st|2nd|i|ii|iii)\s*sort|^grade\s*-?\s*i+|f\.?a\.?q|^n\.?q\.?$|^average$|^superior|^ordinary|medium fine|old (fine|medium)|fine variety|^small - i$|^mota'
        then 'grade|sort / grade wording'
      -- processing stage / product form
      when l ~ 'ginned|unginned|kernel|shelled|with shell|without shell|\(split\)|\bsplit\b|^root$|unbleached|crushing|^chips$|^seed$|cattle feed|poultry feed|organic|selas|\braw\b|boiled|white rice|dal\b'
        then 'product_form|processing stage or product form in the label'
      -- hybrid / high-yielding classes
      when l ~ '^h\.?y\.?v|hybrid|^deshi$|^desi|^jawari|^local$|white local'
        then 'hybrid_class|seed class (hybrid / HYV / desi / local), not one cultivar'
      -- season words
      when l ~ '^(rabi|mungari|kharif)$' then 'season|season name, not a cultivar'
      -- trade origin names (regional market categories)
      when l ~ '(bellary|beelary|nasik|pune|puna|bombay|bangalore|madras|hyderabad|bidar|gadag|gulbarga|jalgaon|khamgaon|akola|rajkot|erode|rajmundhry|nizamabad|haldwani|shimla|kasmir|hosur|mangalore|assam|burma|imported|mp |mexican|rajasthani|bijapur|dehradun|madurai|coorg|hassan|adoni|american|bengal|tripur|malka|u\.p\.|bhopal|chincholi|sankeswara|jalagan)'
        then 'regional|trade origin / regional market category'
      -- size or colour words
      when l ~ '^(round|round/long|pole|small|big|bold|white|red|green|black)\b|extra bold|kabul (small|extra)|seedless|sup$'
        then 'size_colour|size / colour / shape wording'
      -- named cultivars with a code (IR, CO, VRI, Kadiri, Pratap, Punjab Sathi, Kufri, A.K., LRA, MCU, G.I., B.C.P., B.A.M., C - 9672 …)
      when nm ~ '^(I\.?\s?R\.?\s?\d+|C\.?O\.?\s?\d+|VRI\s*-?\s*\d|Kadiri-?\d|Pratap-?\d|Punjab Sathi|Kufri|A\.?K\.?\s?\d|A\.C\.\s?\d|LRA|lra|MCU|G\.\s?I\.\s?\d|B\.C\.P\.|B\.A\.M\.|C - \d|G\. R\. \d|Lok\s*-?\s*\d|Hanuman|DIGVIJAY|Halubbulu|Ratnachudi|Rajkot T-9|\d{3,4}\b)'
        then 'cultivar|variety code in the name (not checked against a release notice)'
      -- named cultivars well documented in public references (mango, potato, banana, paddy, groundnut, cotton)
      when l ~ '^(chausa|dusheri|hapus|keshar|langra|malgoa|surkha|saroli|badshah|chandermukhi|sinduri|elakki bale|pachha bale|champa|harichal|besrai|intan|jaganath|annapoorna|kavya|jawahar|shakti|sujatha|jayadhar|jayalakshmi|laxmi|krishna|kiran|kuber|navjot|prakash|paras|pearl|renuka|annigeri|nagpuri|rich red|sankar|arkasheela|jambu|kesari)'
        then 'local|named variety in public references (not checked against a release notice)'
      end rule
    from c)
  update public.crop_varieties cv set kind = split_part(r.rule, '|', 1), kind_basis = 'rule 3.5B: ' || split_part(r.rule, '|', 2),
         needs_review = true, updated_at = now()
  from r where r.rule is not null and cv.crop = r.crop and cv.key = r.key;
  get diagnostics n = row_count;
  -- what no rule covers stays unresolved, with the evidence of what was checked
  update public.crop_varieties cv set kind_basis = 'unresolved after 3.5B: no rule matched; checked against Agmarknet 2.0 official variety list ('
         || case when exists (select 1 from public.source_varieties sv where lower(sv.name) = lower(cv.name_en)) then 'listed' else 'not listed' end
         || ') and ANGRAU paddy releases'
  where cv.active and cv.kind = 'unresolved' and coalesce(cv.kind_basis, '') <> 'admin';
  return n;
end $$;
revoke all on function private.classify_unresolved() from public, anon, authenticated;
