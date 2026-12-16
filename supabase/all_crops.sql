-- Every crop sold in Andhra mandis (pipeline/produce.py is the source; regenerate this file from it).
-- Run once in the Supabase SQL editor. Safe to run again.
create table if not exists public.crop_names (name_key text primary key, crop text not null);
alter table public.crop_names enable row level security;
drop policy if exists "crop names: everyone can read" on public.crop_names;
create policy "crop names: everyone can read" on public.crop_names for select to anon, authenticated using (true);
grant select on public.crop_names to anon, authenticated;

insert into public.crop_names (name_key, crop) values
  ('ajwan', 'Ajwain'),
  ('alasandegram', 'Cowpea'),
  ('arecanutbetelnutsupari', 'Arecanut'),
  ('arharturredgramwhole', 'Red Gram'),
  ('bajrapearlmilletcumbu', 'Bajra'),
  ('banana', 'Banana'),
  ('bananagreen', 'Raw Banana'),
  ('beans', 'Beans'),
  ('beetroot', 'Beetroot'),
  ('bengalgramgramwhole', 'Bengal Gram'),
  ('bhindiladiesfinger', 'Bhindi'),
  ('bittergourd', 'Bitter Gourd'),
  ('blackgramurdbeanswhole', 'Black Gram'),
  ('bottlegourd', 'Bottle Gourd'),
  ('brinjal', 'Brinjal'),
  ('cabbage', 'Cabbage'),
  ('capsicum', 'Capsicum'),
  ('carrot', 'Carrot'),
  ('cashewnuts', 'Cashew'),
  ('castorseed', 'Castor Seed'),
  ('cauliflower', 'Cauliflower'),
  ('chikoossapota', 'Sapota'),
  ('chilired', 'Red Chilli'),
  ('chillycapsicum', 'Capsicum'),
  ('clusterbeans', 'Cluster Beans'),
  ('coconut', 'Coconut'),
  ('coffee', 'Coffee'),
  ('colacasia', 'Colocasia'),
  ('copra', 'Copra'),
  ('corianderleaves', 'Coriander Leaves'),
  ('corrianderseed', 'Coriander Seed'),
  ('cotton', 'Cotton'),
  ('cowpealobiakaramani', 'Cowpea'),
  ('cucumbarkheera', 'Cucumber'),
  ('drumstick', 'Drumstick'),
  ('drychillies', 'Dry Chillies'),
  ('elephantyamsuran', 'Elephant Yam'),
  ('foxtailmilletnavane', 'Foxtail Millet'),
  ('frenchbeansfrasbean', 'Beans'),
  ('garlic', 'Garlic'),
  ('gingerdry', 'Dry Ginger'),
  ('gingergreen', 'Green Ginger'),
  ('grapes', 'Grapes'),
  ('greenchilli', 'Green Chilli'),
  ('greengrammoongwhole', 'Green Gram'),
  ('greenpeas', 'Green Peas'),
  ('groundnut', 'Groundnut'),
  ('groundnutseed', 'Groundnut Kernels'),
  ('guava', 'Guava'),
  ('gurjaggery', 'Jaggery'),
  ('jackfruit', 'Jack Fruit'),
  ('jackfruitripe', 'Jack Fruit'),
  ('jowarsorghum', 'Jowar'),
  ('jute', 'Jute'),
  ('karbujamuskmelon', 'Muskmelon'),
  ('kulthihorsegram', 'Horse Gram'),
  ('leafyvegetable', 'Leafy Vegetables'),
  ('lemon', 'Lemon'),
  ('lime', 'Lime'),
  ('littlegourdkundru', 'Ivy Gourd'),
  ('maize', 'Maize'),
  ('mango', 'Mango'),
  ('mangorawripe', 'Mango'),
  ('marigoldcalcutta', 'Marigold'),
  ('millets', 'Millets'),
  ('mousambisweetlime', 'Sweet Lime'),
  ('mustard', 'Mustard'),
  ('nigerseedramtil', 'Niger Seed'),
  ('onion', 'Onion'),
  ('orange', 'Orange'),
  ('paddycommon', 'Paddy'),
  ('paddydhanbasmati', 'Paddy (Fine)'),
  ('paddydhancommon', 'Paddy'),
  ('paddyfinesuperfinegradea', 'Paddy (Fine)'),
  ('papaya', 'Papaya'),
  ('papayaraw', 'Papaya'),
  ('peascod', 'Green Peas'),
  ('peaswet', 'Green Peas'),
  ('pineapple', 'Pineapple'),
  ('pomegranate', 'Pomegranate'),
  ('potato', 'Potato'),
  ('pumpkin', 'Pumpkin'),
  ('raddish', 'Radish'),
  ('ragifingermillet', 'Ragi'),
  ('redgram', 'Red Gram'),
  ('redgramarharturwhole', 'Red Gram'),
  ('rice', 'Rice'),
  ('ridgegourdtori', 'Ridge Gourd'),
  ('ridgeguardtori', 'Ridge Gourd'),
  ('safflower', 'Safflower'),
  ('seetapal', 'Custard Apple'),
  ('sesamumsesamegingellytil', 'Sesame'),
  ('snakeguard', 'Snake Gourd'),
  ('soyabean', 'Soyabean'),
  ('sunflower', 'Sunflower'),
  ('sunflowersunflowerseed', 'Sunflower'),
  ('sweetpotato', 'Sweet Potato'),
  ('sweetpumpkin', 'Pumpkin'),
  ('tamarindfruit', 'Tamarind'),
  ('tapioca', 'Tapioca'),
  ('tendercoconut', 'Tender Coconut'),
  ('tobacco', 'Tobacco'),
  ('tomato', 'Tomato'),
  ('turmeric', 'Turmeric'),
  ('watermelon', 'Watermelon'),
  ('wheat', 'Wheat'),
  ('yam', 'Elephant Yam'),
  ('yamratalu', 'Elephant Yam')
on conflict (name_key) do update set crop = excluded.crop;

-- portal commodity name/code -> the app's crop. The codes keep the 25 original crops exactly as before;
-- every other name is looked up in crop_names (letters only, lower case).
create or replace function public.crop_of(name text, code int)
returns text language sql stable set search_path = public as $$
  select coalesce(
    case code when 2 then 'Paddy' when 3 then 'Rice' when 4 then 'Maize' when 5 then 'Jowar'
              when 6 then 'Bengal Gram' when 8 then 'Black Gram' when 49 then 'Red Gram' when 7 then 'Red Gram'
              when 10 then 'Groundnut' when 14 then 'Sunflower' when 123 then 'Castor Seed' when 15 then 'Cotton'
              when 39 then 'Turmeric' when 132 then 'Dry Chillies' when 137 then 'Ajwain' when 74 then 'Jaggery'
              when 23 then 'Onion' when 24 then 'Potato' when 78 then 'Tomato' when 35 then 'Brinjal'
              when 87 then 'Green Chilli' when 154 then 'Cabbage' when 160 then 'Ridge Gourd'
              when 80 then 'Cluster Beans' when 310 then 'Lemon' when 180 then 'Lime' end,
    (select c.crop from public.crop_names c where c.name_key = regexp_replace(lower(coalesce(name, '')), '[^a-z]', '', 'g')));
$$;

-- tag the prices already stored
update public.mandi_prices set crop = public.crop_of(commodity, commodity_code)
where crop is distinct from public.crop_of(commodity, commodity_code);

select crop, count(*) as prices from public.mandi_prices group by crop order by 2 desc;
