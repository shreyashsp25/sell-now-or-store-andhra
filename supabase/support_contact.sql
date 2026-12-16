-- Who farmers contact for help (a forgotten PIN). Set it in the app: Admin -> Help for farmers.
-- Everyone can read it (it is shown on the sign-in screen); only admins can change it.
create table if not exists public.app_settings (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table public.app_settings enable row level security;
drop policy if exists "settings: everyone reads" on public.app_settings;
create policy "settings: everyone reads" on public.app_settings for select to anon, authenticated using (true);
drop policy if exists "settings: admins write" on public.app_settings;
create policy "settings: admins write" on public.app_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.app_settings to anon, authenticated;
grant insert, update, delete on public.app_settings to authenticated;
select count(*) as settings from public.app_settings;
