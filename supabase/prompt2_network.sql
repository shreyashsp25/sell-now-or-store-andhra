-- Prompt 2 (19 Dec 2026): record of the three migrations applied to project ynokxkmmuxvthlmzjtql.
-- Applied with approval (12:33). Additive; existing rows preserved. Full statements as stored in
-- supabase_migrations.schema_migrations: commodity_review_forms_bpt, transaction_network_3_5e, interstate_series_rpc.

-- ===== 1. commodity_review_forms_bpt =====
create table if not exists public.commodity_review (
  name text primary key,
  decision text not null check (decision in ('alias', 'processed_product', 'by_product', 'unresolved')),
  app_crop text, base_crop text, product_form text,
  basis text not null, reviewed_obs bigint, reviewed_at timestamptz not null default now(),
  reviewed_by text not null default 'build review', recheck_note text);
alter table public.commodity_review enable row level security;
create policy "review read" on public.commodity_review for select to anon, authenticated using (true);
create policy "review admin" on public.commodity_review for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.commodity_review to anon, authenticated;
grant insert, update, delete on public.commodity_review to authenticated;
-- 24 rows: 2 aliases (T.V. Cumbu -> Bajra, Balekai -> Raw Banana), 13 processed/by-products linked to a base crop
-- (oils, Dalda, Sugar, Wheat Atta, Maida Atta, Soji, Beaten Rice, Sabu Dan, Riccbcan, Pepper garbled),
-- 9 unresolved (Big Gram, Mataki, Bunch Beans, Chapparad Avare, Jamamkhan, Kuchur, Polherb, Coconut Seed, Other Pulses).
insert into public.crop_names (name_key, crop) values ('tvcumbu', 'Bajra'), ('balekai', 'Raw Banana') on conflict do nothing;

create table if not exists public.crop_forms (
  crop text primary key, form text not null check (form in ('raw', 'dried', 'kernel', 'milled', 'lint', 'pods', 'split', 'by_product', 'processed')),
  base_crop text, note text);
alter table public.crop_forms enable row level security;
create policy "forms read" on public.crop_forms for select to anon, authenticated using (true);
create policy "forms admin" on public.crop_forms for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.crop_forms to anon, authenticated;
grant insert, update, delete on public.crop_forms to authenticated;
-- 27 rows: Paddy raw vs Rice milled; Cashew raw vs Cashew Kernel; Green Chilli raw vs Dry/Red Chilli dried;
-- Groundnut pods / kernels / split; Cotton (seed cotton) vs Cotton Lint vs Cotton Seed; ginger, coconut/copra,
-- tamarind, turmeric, jaggery, banana forms.

-- BPT: the Agmarknet label "B P T"/"BPT" does not state 5204 -> its own key 'bpt' (commercial_class)
insert into public.crop_varieties (crop, key, name_en, name_te, aliases, sort, kind, kind_basis, notes, status)
select c, 'bpt', 'BPT (number not stated)', 'బీపీటీ (సంఖ్య చెప్పలేదు)', array['B P T', 'BPT'], 2, 'commercial_class',
       'Agmarknet label "B P T"/"BPT" names the Bapatla series without the number', 'Usually BPT 5204 in Andhra trade; not assumed', 'curated'
from unnest(array['Paddy', 'Rice', 'Paddy (Fine)']) c
on conflict (crop, key) do update set aliases = excluded.aliases, kind = excluded.kind, kind_basis = excluded.kind_basis, notes = excluded.notes;
update public.crop_varieties set aliases = array(select a from unnest(aliases) a where a not in ('B P T', 'BPT')), updated_at = now()
where key = 'bpt5204' and crop in ('Paddy', 'Rice', 'Paddy (Fine)') and aliases && array['B P T', 'BPT'];
update public.variety_aliases set status = 'rejected', reviewed_at = now(),
  source = source || ' | rejected 19 Dec 2026: the label does not state 5204 (now key "bpt")'
where variety_key = 'bpt5204' and alias in ('B P T', 'BPT') and status <> 'rejected';
insert into public.variety_aliases (crop, alias, variety_key, status, basis, confidence, source, reviewed_at)
select c, a, 'bpt', 'verified', 'exact', 'high', 'Agmarknet label as printed', now()
from unnest(array['Paddy', 'Rice', 'Paddy (Fine)']) c, unnest(array['B P T', 'BPT']) a
on conflict (crop, alias, variety_key) do nothing;
-- private.refresh_commodity_catalogue() patched in place to left join commodity_review: statuses
-- 'processed_product' / 'review_queue'; note "Review queue: N new observations since review" so the daily refresh
-- keeps decisions and re-raises unresolved names when new rows arrive.

-- ===== 2. transaction_network_3_5e =====
create table if not exists public.contributors (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('farmer', 'trader', 'commission_agent', 'rice_miller', 'processor', 'exporter', 'wholesaler', 'fpo')),
  org_name text, district_lgd text, licence_no text,
  status text not null default 'pending' check (status in ('pending', 'verified', 'suspended')),
  verified_by uuid, verified_at timestamptz, note text, created_at timestamptz not null default now());
alter table public.contributors enable row level security;
create policy "contrib: own read" on public.contributors for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "contrib: own insert" on public.contributors for insert to authenticated with check (user_id = auth.uid() and status = 'pending');
create policy "contrib: own update" on public.contributors for update to authenticated using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "contrib: admin delete" on public.contributors for delete to authenticated using (public.is_admin());
grant select, insert, update, delete on public.contributors to authenticated;
create or replace function private.contributor_guard() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if not public.is_admin() then
    new.status := coalesce(old.status, 'pending'); new.verified_by := old.verified_by; new.verified_at := old.verified_at;
  elsif new.status is distinct from coalesce(old.status, '') and new.status = 'verified' then
    new.verified_by := auth.uid(); new.verified_at := now();
  end if;
  return new;
end $$;
create trigger contributor_guard before insert or update on public.contributors for each row execute function private.contributor_guard();

create table if not exists public.buyer_offers (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  crop text not null, variety text, grade text, quality_terms text,
  min_qty numeric check (min_qty is null or min_qty > 0), qty_unit text,
  price numeric not null check (price > 0), price_unit text not null, unit_kg numeric check (unit_kg is null or unit_kg > 0),
  price_per_quintal numeric generated always as (case when unit_kg > 0 then round(price * 100 / unit_kg, 2) end) stored,
  place text, district_lgd text, delivery_terms text, payment_terms text,
  valid_from date not null default current_date, valid_until date not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected', 'withdrawn')),
  evidence_path text, suspicious_reason text, dup_of bigint,
  reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz not null default now(),
  check (valid_until >= valid_from and valid_until <= valid_from + 60));
alter table public.buyer_offers enable row level security;
create policy "offers: read verified active, own, admin" on public.buyer_offers for select to anon, authenticated
  using ((status = 'verified' and valid_until >= current_date) or user_id = auth.uid() or public.is_admin());
create policy "offers: contributors insert own" on public.buyer_offers for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and exists (select 1 from public.contributors c where c.user_id = auth.uid() and c.status <> 'suspended'));
create policy "offers: own withdraw or admin" on public.buyer_offers for update to authenticated using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "offers: admin delete" on public.buyer_offers for delete to authenticated using (public.is_admin());
grant select on public.buyer_offers to anon, authenticated;
grant insert, update, delete on public.buyer_offers to authenticated;
-- private.offer_checks() (before insert/update): non-admins can only withdraw; flags duplicates (same user, crop,
-- variety, price within 3 days), bursts (>10 a day) and prices outside 0.5-1.6x the 30-day Andhra mandi median.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidence', 'evidence', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv'])
on conflict (id) do nothing;
create policy "evidence: own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'evidence' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "evidence: own or admin read" on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "evidence: admin delete" on storage.objects for delete to authenticated using (bucket_id = 'evidence' and public.is_admin());

alter table public.market_observations_private add column if not exists channel text not null default 'web_connector'
  check (channel in ('web_connector', 'admin_import', 'contributor_upload', 'telegram', 'whatsapp_business', 'youtube', 'news', 'publication'));
alter table public.market_observations_private add column if not exists permission text not null default 'internal_only'
  check (permission in ('internal_only', 'display_with_attribution', 'unknown'));
alter table public.market_observations_private add column if not exists evidence_path text;
alter table public.market_observations_private add column if not exists reviewed_at timestamptz;

-- view private.shadow_eval: every logged forecast joined to the first actual (Andhra median or the state median)
-- 0-7 days after its target date; public.shadow_performance() returns aggregates only (crop, h, shown, n, MAE,
-- no-change MAE, share inside the 80% range).

-- ===== 3. interstate_series_rpc =====
create index if not exists interstate_daily_day_idx on public.interstate_daily (day);
create or replace function public.interstate_series(p_from date, p_to date)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(commodity, state, day, markets, modal_median)), '[]'::jsonb)
  from public.interstate_daily where day >= p_from and day < p_to;
$$;
grant execute on function public.interstate_series(date, date) to anon, authenticated;
