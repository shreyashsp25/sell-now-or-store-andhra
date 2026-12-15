-- =====================================================================
-- Account deletion (Google Play User Data policy): a signed-in user can delete their own account.
-- Deleting the auth user removes the profile, saved decisions, price reports, feedback and activity
-- (all reference auth.users with "on delete cascade"). Run once in the SQL Editor; safe to run again.
-- =====================================================================
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = me;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
