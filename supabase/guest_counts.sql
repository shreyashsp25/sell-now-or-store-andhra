-- Counts how many people try the app without an account (no names, no numbers, no device ids): one number per day.
create table if not exists public.guest_counts (
  day   date not null default current_date,
  event text not null check (event in ('guest_start')),
  n     integer not null default 0,
  primary key (day, event)
);
alter table public.guest_counts enable row level security;
drop policy if exists "guest counts: admin read" on public.guest_counts;
create policy "guest counts: admin read" on public.guest_counts for select to authenticated using (public.is_admin());
revoke all on public.guest_counts from anon, authenticated;
grant select on public.guest_counts to authenticated;

create or replace function public.guest_event(e text)
returns void language sql security definer set search_path = public as $$
  insert into public.guest_counts (day, event, n) select current_date, e, 1 where e in ('guest_start')
  on conflict (day, event) do update set n = public.guest_counts.n + 1;
$$;
revoke all on function public.guest_event(text) from public;
grant execute on function public.guest_event(text) to anon, authenticated;

select 'guest counts ready' as status;
