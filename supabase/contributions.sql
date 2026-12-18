-- Part 3.5B: transaction contribution foundation (applied as migrations transaction_contributions and
-- price_reports_retention_nullable). Behind app_settings.contributions_v2 = 'off'. See KNOWN_ISSUES for what is missing
-- (receipt upload UI, storage bucket, OCR).
alter table public.price_reports add column if not exists grade text;
alter table public.price_reports add column if not exists quantity numeric;
alter table public.price_reports add column if not exists quantity_unit text;
alter table public.price_reports add column if not exists gross_weight_kg numeric;
alter table public.price_reports add column if not exists net_weight_kg numeric;
alter table public.price_reports add column if not exists commission_rs numeric;
alter table public.price_reports add column if not exists deductions_rs numeric;
alter table public.price_reports add column if not exists transport_rs numeric;
alter table public.price_reports add column if not exists net_received_rs numeric;
alter table public.price_reports add column if not exists source_type text not null default 'farmer'
  check (source_type in ('farmer', 'fpo', 'cooperative', 'amc', 'trader', 'wholesale_operator', 'procurement_centre'));
alter table public.price_reports add column if not exists consent_at timestamptz;
alter table public.price_reports add column if not exists receipt_path text;
alter table public.price_reports add column if not exists receipt_status text not null default 'none'
  check (receipt_status in ('none', 'uploaded', 'verified', 'rejected'));
alter table public.price_reports add column if not exists dup_of bigint;
alter table public.price_reports add column if not exists suspicious_reason text;
alter table public.price_reports add column if not exists retention_until date default (current_date + 730);
alter table public.price_reports alter column user_id drop not null;
insert into public.app_settings (key, value) values ('contributions_v2', 'off') on conflict (key) do nothing;

create or replace function private.price_report_checks() returns trigger
language plpgsql security definer set search_path = public, private as $$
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
end $$;
drop trigger if exists price_report_checks on public.price_reports;
create trigger price_report_checks before insert on public.price_reports for each row execute function private.price_report_checks();

create or replace view public.farmer_price_aggregate with (security_invoker = false) as
select crop, district, date_trunc('week', report_date)::date as week, count(*) as reports, count(distinct user_id) as reporters,
       percentile_cont(0.5) within group (order by price_rs_q) as median_rs_q, 'farmer_reported' as price_category
from public.price_reports where status = 'approved' and dup_of is null
group by crop, district, date_trunc('week', report_date) having count(distinct user_id) >= 3;
grant select on public.farmer_price_aggregate to anon, authenticated;

create or replace function private.price_report_retention() returns int
language plpgsql security definer set search_path = public, private as $$
declare n int;
begin
  update public.price_reports set user_id = null, receipt_path = null, note = null
   where retention_until < current_date and (user_id is not null or receipt_path is not null);
  get diagnostics n = row_count; return n;
end $$;
select cron.unschedule(jobname) from cron.job where jobname = 'report-retention';
select cron.schedule('report-retention', '15 20 * * *', $$select private.price_report_retention()$$);
