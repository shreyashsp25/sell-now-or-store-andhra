-- =====================================================================
-- Mobile number + 6-digit PIN login (no SMS needed).
-- The app signs farmers in with an internal address made from the number (e.g. 9876543210@farmer.mandidesk.example,
-- a reserved domain that never receives mail); farmers only ever see their mobile number.
-- Supabase setting needed: Authentication -> Sign In / Providers -> Email -> Minimum password length = 6.
-- An admin can set a new PIN for a farmer who forgot theirs. Run once in the SQL Editor; safe to run again.
-- =====================================================================
create or replace function public.admin_set_pin(target uuid, new_pin text)
returns void language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can set a PIN';
  end if;
  if new_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN must be 6 digits';
  end if;
  update auth.users set encrypted_password = extensions.crypt(new_pin, extensions.gen_salt('bf')), updated_at = now()
   where id = target;
  if not found then
    raise exception 'No such account';
  end if;
end $$;

revoke all on function public.admin_set_pin(uuid, text) from public, anon;
grant execute on function public.admin_set_pin(uuid, text) to authenticated;
