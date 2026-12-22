-- Prompt 5 (22 Dec 2026): participant roles, saved calculations, FPO organisations. Applied via MCP migrations
-- p5_roles_calcs_fpo, p5_grants, p5_fpo_org_select_creator. Roles are display-only; admin stays profiles.role (protect_profile).
alter table public.profiles add column if not exists user_roles text[] not null default '{farmer}';
alter table public.profiles add column if not exists prefs jsonb not null default '{}'::jsonb;
alter table public.profiles add constraint profiles_user_roles_ok check (
  cardinality(user_roles) between 1 and 5 and user_roles <@ array['farmer','mill','trader','buyer','fpo']::text[]);
create table if not exists public.saved_calcs (id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('farmer','mill','trader','buyer','fpo','expenses')),
  title text not null check (char_length(title) between 1 and 120), data jsonb not null check (pg_column_size(data) < 20000),
  created_at timestamptz not null default now());
alter table public.saved_calcs enable row level security;
create policy "saved_calcs own" on public.saved_calcs for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create table if not exists public.fpo_orgs (id uuid primary key default gen_random_uuid(), name text not null check (char_length(name) between 2 and 120),
  district text, created_by uuid not null default auth.uid() references auth.users(id) on delete cascade, created_at timestamptz not null default now());
create table if not exists public.fpo_members (org_id uuid not null references public.fpo_orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade, member_role text not null default 'member' check (member_role in ('manager','member')),
  created_at timestamptz not null default now(), primary key (org_id, user_id));
create table if not exists public.fpo_records (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.fpo_orgs(id) on delete cascade,
  member_name text not null check (char_length(member_name) between 1 and 80), member_user uuid references auth.users(id) on delete set null,
  crop text not null, variety text, qty_kg numeric not null check (qty_kg > 0 and qty_kg < 1e8), note text check (char_length(note) <= 300),
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now());
alter table public.fpo_orgs enable row level security; alter table public.fpo_members enable row level security; alter table public.fpo_records enable row level security;
create or replace function public.fpo_role(o uuid) returns text language sql stable security definer set search_path = public as
$$ select member_role from public.fpo_members where org_id = o and user_id = auth.uid() $$;
create or replace function public.fpo_org_created() returns trigger language plpgsql security definer set search_path = public as
$$ begin insert into public.fpo_members(org_id, user_id, member_role) values (new.id, new.created_by, 'manager'); return new; end $$;
create trigger fpo_org_created after insert on public.fpo_orgs for each row execute function public.fpo_org_created();
create policy "fpo_orgs read members" on public.fpo_orgs for select using (created_by = auth.uid() or public.fpo_role(id) is not null);
create policy "fpo_orgs create" on public.fpo_orgs for insert with check (created_by = auth.uid());
create policy "fpo_orgs manager update" on public.fpo_orgs for update using (public.fpo_role(id) = 'manager');
create policy "fpo_orgs manager delete" on public.fpo_orgs for delete using (public.fpo_role(id) = 'manager');
create policy "fpo_members read" on public.fpo_members for select using (user_id = auth.uid() or public.fpo_role(org_id) = 'manager');
create policy "fpo_members manager add" on public.fpo_members for insert with check (public.fpo_role(org_id) = 'manager');
create policy "fpo_members manager remove" on public.fpo_members for delete using (public.fpo_role(org_id) = 'manager' or user_id = auth.uid());
create policy "fpo_records read" on public.fpo_records for select using (public.fpo_role(org_id) = 'manager' or (member_user = auth.uid() and public.fpo_role(org_id) is not null));
create policy "fpo_records manager write" on public.fpo_records for insert with check (public.fpo_role(org_id) = 'manager' and created_by = auth.uid());
create policy "fpo_records manager update" on public.fpo_records for update using (public.fpo_role(org_id) = 'manager') with check (public.fpo_role(org_id) = 'manager');
create policy "fpo_records manager delete" on public.fpo_records for delete using (public.fpo_role(org_id) = 'manager');
revoke all on public.saved_calcs, public.fpo_orgs, public.fpo_members, public.fpo_records from anon;
grant select, insert, update, delete on public.saved_calcs, public.fpo_orgs, public.fpo_members, public.fpo_records to authenticated;
grant update (user_roles, prefs) on public.profiles to authenticated;

-- Prompt 6 (23 Dec 2026): FPO paid status, quantity label, grade; manager adds members by mobile; manager-only member names.
alter table public.fpo_records add column if not exists paid boolean not null default false;
alter table public.fpo_records add column if not exists qty_label text check (char_length(qty_label) <= 60);
alter table public.fpo_records add column if not exists grade text check (char_length(grade) <= 40);
-- functions fpo_invite(o uuid, mobile text) and fpo_member_names(o uuid): security definer, manager-only (see migrations
-- p6_fpo_paid_invite, p6_fpo_member_names); execute granted to authenticated only.
