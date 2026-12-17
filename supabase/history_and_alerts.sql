-- Applied to the live project on 17 Dec 2026.
-- 1. Sudden-change price alerts: direction 'jump', target = % move in about a week (3-100).
alter table public.price_alerts drop constraint if exists price_alerts_direction_check;
alter table public.price_alerts add constraint price_alerts_direction_check check (direction in ('above', 'below', 'jump'));
alter table public.price_alerts drop constraint if exists price_alerts_jump_pct;
alter table public.price_alerts add constraint price_alerts_jump_pct check (direction <> 'jump' or (target_rs_q >= 3 and target_rs_q <= 100));

-- 2. Change history (admins read; written only by triggers).
create table if not exists public.change_history (
  id bigint generated always as identity primary key, at timestamptz not null default now(), by_user uuid default auth.uid(),
  tbl text not null, action text not null, row_key text, old_row jsonb, new_row jsonb);
create index if not exists change_history_at_idx on public.change_history (at desc);
alter table public.change_history enable row level security;
drop policy if exists "history: admins read" on public.change_history;
create policy "history: admins read" on public.change_history for select to authenticated using (public.is_admin());
grant select on public.change_history to authenticated;
revoke all on public.change_history from anon;
create or replace function public.log_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.change_history (tbl, action, row_key, old_row, new_row)
  values (tg_table_name, tg_op,
          coalesce(case when tg_op = 'DELETE' then null else to_jsonb(new) end, to_jsonb(old)) ->> coalesce(tg_argv[0], 'id'),
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end);
  return coalesce(new, old);
end $$;
drop trigger if exists crop_varieties_history on public.crop_varieties;
create trigger crop_varieties_history after insert or update or delete on public.crop_varieties for each row execute function public.log_change('key');
drop trigger if exists unit_reports_history on public.unit_reports;
create trigger unit_reports_history after update or delete on public.unit_reports for each row execute function public.log_change('id');
drop trigger if exists storage_rents_history on public.storage_rents;
create trigger storage_rents_history after update or delete on public.storage_rents for each row execute function public.log_change('id');
drop trigger if exists app_settings_history on public.app_settings;
create trigger app_settings_history after insert or update or delete on public.app_settings for each row execute function public.log_change('key');
