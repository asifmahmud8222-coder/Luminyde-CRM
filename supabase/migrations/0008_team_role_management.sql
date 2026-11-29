-- Allow trusted server service_role / SQL Editor maintenance updates to profiles.role
-- while still blocking self-escalation from non-admin authenticated sessions.
create or replace function public.prevent_self_role_escalation()
returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if old.role is distinct from new.role
     and coalesce(auth.role(), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Only an administrator can change a team role';
  end if;
  return new;
end;
$$;

drop policy if exists "administrators can manage profiles" on public.profiles;
create policy "administrators can manage profiles" on public.profiles
for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant update (full_name, role) on public.profiles to authenticated;
grant all on public.profiles to service_role;
