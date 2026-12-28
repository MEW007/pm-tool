-- User names (BUILD_PLAN.md Phase 8).
--
-- A magic-link sign-up has no name, so profiles.full_name stays empty and
-- colleagues only see an e-mail address. set_profile_name() lets a user name
-- himself, and a company admin name anyone; optionally the name is also
-- copied to that person's rows in project teams (project_members.name), which
-- only project admins could otherwise edit.

create function set_profile_name(p_profile_id uuid, p_name text, p_update_members boolean default true)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  n text := nullif(trim(coalesce(p_name, '')), '');
begin
  if auth.uid() is null or (p_profile_id <> auth.uid() and not is_company_admin()) then
    raise exception 'You can only change your own name';
  end if;
  if n is null then
    raise exception 'A name is required';
  end if;

  update profiles set full_name = n where id = p_profile_id;
  if not found then
    raise exception 'Profile not found';
  end if;

  if p_update_members then
    update project_members set name = n where profile_id = p_profile_id;
  end if;
end;
$$;

revoke execute on function set_profile_name(uuid, text, boolean) from public, anon;
grant execute on function set_profile_name(uuid, text, boolean) to authenticated;
