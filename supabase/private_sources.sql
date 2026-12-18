-- Part 3.5C: private / non-government price observations (applied 18-19 Dec 2026 as migrations
-- private_observations_chilliyard, chilliyard_parser_fix, chilliyard_parser_fix2, private_sources_pilot_3_5c).
-- Rules: kept apart from public.mandi_prices; admin-only (RLS); every row has a source URL, the source's own date, its
-- original unit and a price category; nothing here feeds farmer prices, revenue, alerts, rankings or sell/hold.
-- Rollback: select cron.unschedule('private-chilliyard'); drop function private.queue_chilliyard(), private.ingest_chilliyard(text);
--           drop table public.market_observations_private; (and remove the 'chilliyard' branch from private.process_responses)

alter table public.price_providers add column if not exists stage text;          -- discovered | accessible | permitted | connected | tested | automated | blocked
alter table public.price_providers add column if not exists independence text;   -- independent | redistributes_government | advertisements | news_reports | government | unknown
alter table public.price_providers add column if not exists display_allowed boolean not null default true;
alter table public.price_providers add constraint price_providers_stage_chk check (stage is null or stage in
  ('discovered', 'accessible', 'permitted', 'connected', 'tested', 'automated', 'blocked'));
alter table public.price_providers add constraint price_providers_indep_chk check (independence is null or independence in
  ('independent', 'redistributes_government', 'advertisements', 'news_reports', 'government', 'unknown'));

create table if not exists public.market_observations_private (
  id bigint generated always as identity primary key,
  provider_id text not null references public.price_providers(id),
  source_url text not null,
  retrieved_at timestamptz not null default now(),
  observed_date date, published_note text,
  commodity text not null, crop text, variety_raw text, variety_key text, grade text,
  location text, state text, district_lgd text,
  price_min numeric, price_max numeric, price_value numeric,
  currency text not null default 'INR', unit text not null, unit_kg numeric,
  price_per_quintal_min numeric, price_per_quintal_max numeric,
  product_form text,
  price_category text not null check (price_category in ('verified_farmer_sale', 'completed_auction', 'wholesale_mandi_transaction',
    'buyer_procurement_offer', 'private_trader_buying_quotation', 'seller_asking_price', 'wholesale_distributor_quotation',
    'processor_procurement_price', 'ex_mill_price', 'government_modal_price', 'government_procurement_price', 'msp', 'retail_price',
    'export_quotation', 'historical_price', 'model_estimate', 'unverified_report', 'market_rate_report')),
  party text not null default 'unknown' check (party in ('buyer', 'seller', 'market', 'reporter', 'unknown')),
  transaction_status text not null check (transaction_status in ('completed', 'quotation', 'offer', 'advertisement', 'news_report', 'market_report')),
  min_order text, quality text, transport_terms text,
  verification text not null default 'unverified' check (verification in ('unverified', 'corroborated', 'verified', 'rejected')),
  syndicates text, evidence text,
  dedupe_hash text not null unique,
  created_at timestamptz not null default now());
create index if not exists mop_crop_idx on public.market_observations_private (crop, observed_date desc);
alter table public.market_observations_private enable row level security;
drop policy if exists "private obs: admin" on public.market_observations_private;
create policy "private obs: admin" on public.market_observations_private for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.market_observations_private to authenticated;

-- Connector: ChilliYard daily Guntur / Byadagi chilli rates. robots.txt allows /en/market_prices/; the page footer says
-- "Copyright, All rights reserved", so rows are stored for internal comparison only (price_providers.display_allowed = false).
create or replace function private.queue_chilliyard()
returns void language plpgsql security definer set search_path = public, private as $$
declare rid bigint;
begin
  select net.http_get(url := 'https://chilliyard.in/en/market_prices/daily-major-market_prices/',
    headers := jsonb_build_object('User-Agent', 'MandiDeskAP/1.0 (+https://github.com/shreyashsp25/sell-now-or-store-andhra)'),
    timeout_milliseconds := 30000) into rid;
  insert into private.fetch_queue (request_id, kind, day) values (rid, 'chilliyard', current_date);
end $$;

create or replace function private.ingest_chilliyard(html text)
returns int language plpgsql security definer set search_path = public, private as $$
declare upd date; sec text; art text; mk text; v text; lo text; hi text; n int := 0;
begin
  if html is null or position('mp-card__name' in html) = 0 then raise exception 'schema change: no price cards'; end if;
  upd := to_date((regexp_match(html, 'Updated\s+(\d{1,2}\s+\w{3}\s+\d{4})'))[1], 'DD Mon YYYY');
  if upd is null then raise exception 'schema change: no "Updated <date>"'; end if;
  foreach sec in array (regexp_split_to_array(html, '<section class="mp-market"'))[2:] loop
    mk := btrim((regexp_match(sec, '</i>\s*([^<]+)</h2>'))[1], E' \n\r\t');
    if mk is null then continue; end if;
    foreach art in array (regexp_split_to_array(split_part(sec, '</section>', 1), '<article class="mp-card">'))[2:] loop
      v := replace(trim((regexp_match(art, 'mp-card__name">([^<]+)</h3>'))[1]), '&amp;', '&');
      lo := (regexp_match(art, '<dt>From</dt><dd>₹([0-9,]+)</dd>'))[1];
      hi := (regexp_match(art, '<dt>To</dt><dd>₹([0-9,]+)</dd>'))[1];
      if v is null or lo is null or hi is null then raise exception 'schema change: card without name/From/To'; end if;
      insert into public.market_observations_private (provider_id, source_url, observed_date, commodity, crop, variety_raw, location, state,
        price_min, price_max, unit, unit_kg, price_per_quintal_min, price_per_quintal_max, product_form, price_category, party,
        transaction_status, evidence, dedupe_hash)
      values ('chilliyard', 'https://chilliyard.in/en/market_prices/daily-major-market_prices/', upd, 'Dry Chillies', 'Dry Chillies', v,
        mk, case when mk ilike '%(A.P)%' then 'Andhra Pradesh' when mk ilike '%(K.A)%' then 'Karnataka' end,
        replace(lo, ',', '')::numeric, replace(hi, ',', '')::numeric, 'quintal', 100,
        replace(lo, ',', '')::numeric, replace(hi, ',', '')::numeric, 'dry red chilli', 'market_rate_report', 'market', 'market_report',
        mk || ' · ' || v || ' · From ₹' || lo || ' To ₹' || hi || ' per quintal · Updated ' || to_char(upd, 'DD Mon YYYY'),
        md5('chilliyard|' || upd || '|' || mk || '|' || v || '|' || lo || '|' || hi))
      on conflict (dedupe_hash) do nothing;
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function private.ingest_chilliyard(text) from public, anon, authenticated;
-- private.process_responses(): a 'chilliyard' branch calls ingest_chilliyard and logs to private.fetch_log (provider 'chilliyard');
-- the non-JSON guard skips kind 'chilliyard'. Errors ("schema change: ...") are logged like every other job.
select cron.schedule('private-chilliyard', '45 6 * * *', $$select private.queue_chilliyard()$$);   -- 12:15 IST daily

-- Provider rows added in migration private_sources_pilot_3_5c: gamanimpex, gunturmirchi, commodityonline, napanta, kisandeals,
-- bhumiai, indiamart, news_media, bijak, agribazaar, agriwatch (see PRIVATE_AGRICULTURAL_SOURCE_DIRECTORY.md), plus five
-- dated pilot observations (2 Telangana Today cotton, 2 FreshPlaza mango, 1 IndiaMART mango advert), all 'unverified'.

-- Part 3.5C.1 (migration saved_decisions_quantity_entry): the farmer's quantity as entered, next to quantity_q.
alter table public.saved_decisions add column if not exists quantity_entry jsonb
  check (quantity_entry is null or (jsonb_typeof(quantity_entry) = 'object' and quantity_entry ? 'n' and quantity_entry ? 'u'));
