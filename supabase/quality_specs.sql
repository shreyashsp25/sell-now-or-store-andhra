-- Applied to the live project on 18 Dec 2026. Official limits for buying at MSP (Fair Average Quality), with source.
create table if not exists public.quality_specs (
  crop text not null, param text not null, max_value numeric not null, spec text not null, source text not null,
  valid_from date not null, primary key (crop, param, spec, valid_from));
alter table public.quality_specs enable row level security;
drop policy if exists "qs: everyone reads" on public.quality_specs;
drop policy if exists "qs: admins change" on public.quality_specs;
create policy "qs: everyone reads" on public.quality_specs for select using (true);
create policy "qs: admins change" on public.quality_specs for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.quality_specs to anon, authenticated; grant insert, update, delete on public.quality_specs to authenticated;
drop trigger if exists quality_specs_history on public.quality_specs;
create trigger quality_specs_history after insert or update or delete on public.quality_specs for each row execute function public.log_change('param');
insert into public.quality_params (crop, key, name_en, name_te, unit, sort) values
 ('Paddy','foreign','Foreign matter (stones, straw, mud)','ఇతర పదార్థాలు (రాళ్లు, గడ్డి, మట్టి)','%',6),
 ('Paddy','immature','Immature, shrunken, shrivelled grains','పక్వం కాని, ముడుచుకున్న గింజలు','%',7),
 ('Paddy','admixture','Admixture of lower class','తక్కువ రకం కలయిక','%',8),
 ('Paddy (Fine)','foreign','Foreign matter (stones, straw, mud)','ఇతర పదార్థాలు (రాళ్లు, గడ్డి, మట్టి)','%',6),
 ('Paddy (Fine)','immature','Immature, shrunken, shrivelled grains','పక్వం కాని, ముడుచుకున్న గింజలు','%',7),
 ('Paddy (Fine)','admixture','Admixture of lower class','తక్కువ రకం కలయిక','%',8)
on conflict (crop, key) do nothing;
update public.quality_params set name_en = 'Damaged, discoloured, sprouted, weevilled grains', name_te = 'దెబ్బతిన్న, రంగు మారిన, మొలకెత్తిన, పురుగు పట్టిన గింజలు'
 where crop in ('Paddy','Paddy (Fine)') and key = 'damaged';
update public.quality_params set active = false where crop in ('Paddy','Paddy (Fine)') and key = 'impurities';
-- Uniform specifications of paddy (KMS 2020-21 to 2024-25): foreign matter 1% inorganic + 1% organic, damaged/discoloured/
-- sprouted/weevilled 5% (damaged, sprouted, weevilled at most 4%), immature/shrunken/shrivelled 3%, admixture 6%, moisture 17%.
insert into public.quality_specs (crop, param, max_value, spec, source, valid_from)
select c, p, v, 'MSP FAQ (Govt of India uniform specifications)', 'Dept of Food & Public Distribution, uniform specifications of paddy (KMS 2020-21 to 2024-25)', date '2020-10-01'
from (values ('moisture', 17.0), ('foreign', 2.0), ('damaged', 5.0), ('immature', 3.0), ('admixture', 6.0)) as s(p, v),
     (values ('Paddy'), ('Paddy (Fine)')) as cc(c)
on conflict do nothing;
