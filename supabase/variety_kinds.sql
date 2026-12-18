-- What each entry of the variety catalogue actually is (Part 3.5A). Additive; safe to re-run.
-- A mandi "variety" label is often not a cultivar: "Fine", "Coarse" (grain class), "FAQ" (grade), "Boiled", "Sela",
-- "Broken" (processing / product form), "Dawat" (brand), "Red", "Big" (colour / size), "Local", "Hybrid" (type).
-- The classifier only reads the name; anything it cannot place is 'unresolved' and flagged for review.
alter table public.crop_varieties add column if not exists kind text
  check (kind in ('cultivar', 'official', 'local', 'commercial_class', 'grade', 'product_form', 'brand', 'size_colour', 'unnamed', 'unresolved'));
alter table public.crop_varieties add column if not exists grain_class text;
alter table public.crop_varieties add column if not exists product_form text;
alter table public.crop_varieties add column if not exists kind_basis text;

create or replace function public.classify_variety(p_crop text, p_name text, p_key text, p_status text, p_code text,
  out kind text, out grain_class text, out product_form text, out basis text)
language plpgsql immutable as $$
declare n text := lower(coalesce(p_name, ''));
begin
  grain_class := case when n ~ '\msuper\s*fine\M' then 'super fine' when n ~ '\mfine\M' then 'fine' when n ~ '\mmedium\M' then 'medium'
                      when n ~ '\mcoarse\M' then 'coarse' end;
  product_form := case when n ~ '\mbroken|\mmogra\M|\mtibar\M|\mdubar\M|\mkanki\M|\mkinki\M' then 'broken'
                       when n ~ '\m(boiled|sela|parboiled|wand)\M' then 'parboiled'
                       when n ~ '\mraw\M' then 'raw'
                       when n ~ '\msplit\M|\mdal\M' then 'split'
                       when n ~ '\mkernel' then 'kernel' when n ~ '\mpods?\M' then 'pods' end;
  if p_key = 'unnamed' then kind := 'unnamed'; basis := 'unnamed bucket';
  elsif p_status = 'official' or p_code is not null then kind := 'official'; basis := 'official variety list';
  elsif n ~ '^\s*(faq|non[- ]?faq|govt\.?\s*quality|fair average quality|a\s*grade|b\s*grade|grade\s*[a-z0-9]+)\s*$' then kind := 'grade'; basis := 'quality grade word';
  elsif n ~ '^\s*(fine|super\s*fine|medium|coarse|common|sadharan|ordinary|superior|fine \(basmati\)|non\s*basmati|hybrid|sona (fine|medium|coarse))\s*$'
        then kind := 'commercial_class'; basis := 'market class word';
  elsif n ~ '^\s*(local|desi|country|nati|native)\s*$' then kind := 'local'; basis := 'local / desi type';
  elsif n ~ '^\s*(red|white|yellow|black|green|big|small|bold|medium \(size\)|large|ordinary \(split\)|small \(split\))\s*$' then kind := 'size_colour'; basis := 'colour or size word';
  elsif n ~ '\m(dawat|kohinoor|amira|doon|golden|rose|swadras|amras|kalimunch|suvarna best)\M' then kind := 'brand'; basis := 'trade brand word';
  elsif product_form is not null and p_crop in ('Rice', 'Paddy', 'Paddy (Fine)') and n !~ '^\s*[a-z]{2,5}[- ]?\d' then kind := 'product_form'; basis := 'processing / product form word';
  elsif n ~ '^\s*[a-z]{1,5}[- .]?\s?\d{1,5}' or n ~ '\m(bpt|mtu|adt|ir|co|pr|jl|tmv|lrg|mr|ksl|nlr|rgl|ws|gbr)[- ]?\d' then kind := 'cultivar'; basis := 'breeder code pattern';
  elsif n ~ '\m(sona|samba|masuri|mashuri|masoori|ponni|basmati|jaya|hansa|rajahamsa|swarna|vijetha|teja|sanna|kaddi)\M' then kind := 'cultivar'; basis := 'known cultivar / cultivar-group name';
  elsif p_status = 'curated' then kind := 'cultivar'; basis := 'curated catalogue entry';
  else kind := 'unresolved'; basis := 'not recognised';
  end if;
end $$;

update public.crop_varieties v set kind = c.kind, grain_class = c.grain_class, product_form = c.product_form, kind_basis = c.basis,
  needs_review = coalesce(v.needs_review, false) or c.kind = 'unresolved'
from (select crop, key, (public.classify_variety(crop, name_en, key, status, variety_code)).* from public.crop_varieties) c
where c.crop = v.crop and c.key = v.key and v.kind is distinct from c.kind;

create or replace function public.crop_varieties_classify() returns trigger language plpgsql as $$
declare c record;
begin
  if tg_op = 'INSERT' or new.name_en is distinct from old.name_en or new.status is distinct from old.status then
    select * into c from public.classify_variety(new.crop, new.name_en, new.key, new.status, new.variety_code);
    if new.kind is null or tg_op = 'UPDATE' and old.kind_basis is distinct from 'admin' then
      new.kind := c.kind; new.grain_class := c.grain_class; new.product_form := c.product_form; new.kind_basis := c.basis;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists crop_varieties_classify on public.crop_varieties;
create trigger crop_varieties_classify before insert or update on public.crop_varieties for each row execute function public.crop_varieties_classify();
