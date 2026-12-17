-- Quality parameters per crop ('*' = any other crop). Names and units only: the app does not turn quality into a price
-- until there is verified lot-level data (quality + price) to learn that from.
create table if not exists public.quality_params (
  crop text not null, key text not null, name_en text not null, name_te text not null, unit text, sort int not null default 0,
  active boolean not null default true, primary key (crop, key));
alter table public.quality_params enable row level security;
drop policy if exists "qp: everyone reads" on public.quality_params;
drop policy if exists "qp: admins change" on public.quality_params;
create policy "qp: everyone reads" on public.quality_params for select using (true);
create policy "qp: admins change" on public.quality_params for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.quality_params to anon, authenticated; grant insert, update, delete on public.quality_params to authenticated;
insert into public.quality_params (crop, key, name_en, name_te, unit, sort) values
('Paddy','moisture','Moisture','తేమ','%',1),
('Paddy','grain_length','Grain length','గింజ పొడవు','mm',2),
('Paddy','milling','Milling recovery','మిల్లింగ్ రికవరీ','%',3),
('Paddy','impurities','Impurities','మలినాలు','%',4),
('Paddy','damaged','Damaged grains','దెబ్బతిన్న గింజలు','%',5),
('Rice','grain_length','Grain length','గింజ పొడవు','mm',1),
('Rice','broken','Broken grains','విరిగిన గింజలు','%',2),
('Rice','polish','Polished','పాలిష్','yes/no',3),
('Rice','age','Age','పాతదనం','months',4),
('Rice','purity','Purity','స్వచ్ఛత','%',5),
('Rice','aroma','Aroma','సువాసన','yes/no',6),
('Cashew','outturn','Kernel outturn','గింజ అవుట్‌టర్న్','lbs/80kg bag',1),
('Cashew','nut_count','Nut count','గింజల సంఖ్య','nuts/kg',2),
('Cashew','moisture','Moisture','తేమ','%',3),
('Cashew','defective','Defective nuts','లోపమున్న గింజలు','%',4),
('Cashew','immature','Immature nuts','పక్వం కాని గింజలు','%',5),
('Mango','size','Fruit size','పండు పరిమాణం','g/fruit',1),
('Mango','ripeness','Ripeness','పక్వత','raw/half/ripe',2),
('Mango','sweetness','Sweetness (Brix)','తీపి (బ్రిక్స్)','°Brix',3),
('Mango','skin_damage','Skin damage','చర్మం దెబ్బ','%',4),
('Mango','export','Export quality','ఎగుమతి నాణ్యత','yes/no',5),
('Dry Chillies','moisture','Moisture','తేమ','%',1),
('Dry Chillies','colour','Colour value','రంగు విలువ','ASTA',2),
('Dry Chillies','pungency','Pungency','ఘాటు','SHU',3),
('Dry Chillies','stems','Stem content','తొడిమలు','%',4),
('Dry Chillies','discoloured','Discoloured pods','రంగు మారిన కాయలు','%',5),
('Onion','bulb_size','Bulb size','గడ్డ పరిమాణం','mm',1),
('Onion','colour','Colour','రంగు','red/pink/white',2),
('Onion','sprouting','Sprouting','మొలకలు','%',3),
('Onion','moisture','Moisture','తేమ','%',4),
('Tomato','firmness','Firmness','గట్టితనం','firm/soft',1),
('Tomato','ripeness','Ripeness','పక్వత','green/half/red',2),
('Tomato','size','Size','పరిమాణం','g/fruit',3),
('Tomato','damaged','Damaged','దెబ్బతిన్నవి','%',4),
('Maize','moisture','Moisture','తేమ','%',1),
('Maize','fungal','Fungal damage','బూజు','%',2),
('Maize','damaged','Damaged grains','దెబ్బతిన్న గింజలు','%',3),
('Maize','foreign','Foreign matter','ఇతర పదార్థాలు','%',4),
('Groundnut','moisture','Moisture','తేమ','%',1),
('Groundnut','shelling','Shelling percentage','ఒలుపు శాతం','%',2),
('Groundnut','kernel_count','Kernel count','గింజల సంఖ్య','kernels/oz',3),
('Groundnut','oil','Oil content','నూనె శాతం','%',4),
('Cotton','staple','Fibre length','దూది పొడవు','mm',1),
('Cotton','strength','Fibre strength','దూది బలం','g/tex',2),
('Cotton','micronaire','Micronaire','మైక్రోనేర్','value',3),
('Cotton','moisture','Moisture','తేమ','%',4),
('Cotton','trash','Trash / contamination','చెత్త','%',5),
('Turmeric','curcumin','Curcumin','కర్క్యుమిన్','%',1),
('Turmeric','polish','Polished','పాలిష్','yes/no',2),
('Turmeric','moisture','Moisture','తేమ','%',3),
('Turmeric','colour','Colour','రంగు','—',4),
('Banana','maturity','Maturity','పక్వత','—',1),
('Banana','bunch_weight','Bunch weight','గెల బరువు','kg',2),
('Banana','hands','Hands per bunch','గెలలో హస్తాలు','count',3),
('Banana','damage','Skin damage','చర్మం దెబ్బ','%',4),
('Coconut','size','Size','పరిమాణం','g/nut',1),
('Coconut','maturity','Maturity','పక్వత','—',2),
('Coconut','copra','Copra per nut','కొబ్బరి (కాప్రా)','g/nut',3),
('Potato','size','Tuber size','దుంప పరిమాణం','mm',1),
('Potato','dry_matter','Dry matter','పొడి పదార్థం','%',2),
('Potato','greening','Greening','పచ్చబడినవి','%',3),
('*','moisture','Moisture','తేమ','%',1),
('*','foreign','Foreign matter','ఇతర పదార్థాలు','%',2),
('*','damaged','Damaged','దెబ్బతిన్నవి','%',3),
('Paddy (Fine)','moisture','Moisture','తేమ','%',1),
('Paddy (Fine)','grain_length','Grain length','గింజ పొడవు','mm',2),
('Paddy (Fine)','milling','Milling recovery','మిల్లింగ్ రికవరీ','%',3),
('Paddy (Fine)','impurities','Impurities','మలినాలు','%',4),
('Paddy (Fine)','damaged','Damaged grains','దెబ్బతిన్న గింజలు','%',5),
('Bengal Gram','moisture','Moisture','తేమ','%',1),
('Bengal Gram','grain_size','Grain size','గింజ పరిమాణం','mm',2),
('Bengal Gram','purity','Purity','స్వచ్ఛత','%',3),
('Bengal Gram','damaged','Damaged grains','దెబ్బతిన్న గింజలు','%',4),
('Bengal Gram','weevil','Insect damage','పురుగు దెబ్బ','%',5),
('Black Gram','moisture','Moisture','తేమ','%',1),
('Black Gram','grain_size','Grain size','గింజ పరిమాణం','mm',2),
('Black Gram','purity','Purity','స్వచ్ఛత','%',3),
('Black Gram','damaged','Damaged grains','దెబ్బతిన్న గింజలు','%',4),
('Black Gram','weevil','Insect damage','పురుగు దెబ్బ','%',5),
('Red Gram','moisture','Moisture','తేమ','%',1),
('Red Gram','grain_size','Grain size','గింజ పరిమాణం','mm',2),
('Red Gram','purity','Purity','స్వచ్ఛత','%',3),
('Red Gram','damaged','Damaged grains','దెబ్బతిన్న గింజలు','%',4),
('Red Gram','weevil','Insect damage','పురుగు దెబ్బ','%',5),
('Green Gram','moisture','Moisture','తేమ','%',1),
('Green Gram','grain_size','Grain size','గింజ పరిమాణం','mm',2),
('Green Gram','purity','Purity','స్వచ్ఛత','%',3),
('Green Gram','damaged','Damaged grains','దెబ్బతిన్న గింజలు','%',4),
('Green Gram','weevil','Insect damage','పురుగు దెబ్బ','%',5),
('Groundnut Kernels','moisture','Moisture','తేమ','%',1),
('Groundnut Kernels','kernel_count','Kernel count','గింజల సంఖ్య','kernels/oz',2),
('Groundnut Kernels','damaged','Damaged kernels','దెబ్బతిన్న గింజలు','%',3),
('Groundnut Kernels','oil','Oil content','నూనె శాతం','%',4),
('Raw Banana','maturity','Maturity','పక్వత','—',1),
('Raw Banana','bunch_weight','Bunch weight','గెల బరువు','kg',2),
('Raw Banana','hands','Hands per bunch','గెలలో హస్తాలు','count',3),
('Raw Banana','damage','Skin damage','చర్మం దెబ్బ','%',4)
on conflict (crop, key) do nothing;

-- A farmer's own lot quality (self-reported or from a lab report). Private to the farmer; admins can see it.
create table if not exists public.lot_quality (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  crop text not null check (length(crop) between 1 and 60),
  variety text check (variety is null or length(variety) <= 60),
  basis text not null check (basis in ('self', 'lab')),
  lab_name text check (lab_name is null or length(lab_name) <= 120),
  vals jsonb not null default '{}'::jsonb check (jsonb_typeof(vals) = 'object' and length(vals::text) <= 2000),
  sold_price_rs_q numeric check (sold_price_rs_q is null or (sold_price_rs_q > 0 and sold_price_rs_q < 10000000)),
  note text check (note is null or length(note) <= 300)
);
alter table public.lot_quality enable row level security;
drop policy if exists "lq: own or admin" on public.lot_quality;
drop policy if exists "lq: insert own" on public.lot_quality;
drop policy if exists "lq: delete own" on public.lot_quality;
create policy "lq: own or admin" on public.lot_quality for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "lq: insert own" on public.lot_quality for insert to authenticated with check (user_id = auth.uid());
create policy "lq: delete own" on public.lot_quality for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.lot_quality to authenticated;
revoke all on public.lot_quality from anon;
drop trigger if exists quality_params_history on public.quality_params;
create trigger quality_params_history after insert or update or delete on public.quality_params for each row execute function public.log_change('key');
