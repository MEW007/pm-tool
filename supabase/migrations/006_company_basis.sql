-- Company basis (BUILD_PLAN.md §3.8, Phase 4b).
--
-- Adds company-wide data for use in the installation company:
--   * profiles.company_role: 'admin' (CEO/office) or 'staff'; NULL = no company access
--   * clients and contacts (company-wide address book)
--   * projects.kind (job/team/client), projects.client_id, projects.risks_enabled
--   * project_members.contact_id (same person reused across projects)
--
-- Visibility rule (Q13): project data stays visible to project members only,
-- except company admins, who can READ every project. That is done by widening
-- is_project_member() below, so every existing SELECT policy and every
-- security_invoker view picks it up. Editing stays tied to project membership:
-- is_project_editor() / is_project_admin() are unchanged.
--
-- The first company admin is set once in the Supabase SQL editor, e.g.:
--   update profiles set company_role = 'admin' where email = '...';
-- (the guard trigger below allows changes made outside an end-user session).

-- 1. Company roles ------------------------------------------------------------

alter table profiles
  add column company_role text check (company_role in ('admin', 'staff'));

-- Transition for existing (development) users: whoever already administers a
-- project becomes company admin, every other existing profile becomes staff.
update profiles p
set company_role = case
  when exists (
    select 1 from project_members m
    where m.profile_id = p.id and m.access_level = 'admin' and m.is_active
  ) then 'admin'
  else 'staff'
end
where company_role is null;

create function is_company_admin()
returns boolean
language sql stable
security definer set search_path = public
as $$
  select exists (
    select 1 from profiles where id = auth.uid() and company_role = 'admin'
  );
$$;

create function is_company_staff()
returns boolean
language sql stable
security definer set search_path = public
as $$
  select exists (
    select 1 from profiles where id = auth.uid() and company_role in ('admin', 'staff')
  );
$$;

-- Company admins can read every project (not edit it).
create or replace function is_project_member(p_project_id uuid)
returns boolean
language sql stable
security definer set search_path = public
as $$
  select is_company_admin() or exists (
    select 1 from project_members
    where project_id = p_project_id
      and profile_id = auth.uid()
      and is_active
  );
$$;

-- profiles_update_own (003) lets users edit their own row; this trigger stops
-- them from changing their own company_role. Only a company admin may change
-- roles. auth.uid() is NULL in the SQL editor / service context, which is how
-- the very first admin gets set.
create function profiles_guard_company_role()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.company_role is distinct from old.company_role
     and auth.uid() is not null
     and not is_company_admin() then
    raise exception 'Only a company admin can change company roles';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_company_role
  before update on profiles
  for each row execute function profiles_guard_company_role();

create policy profiles_update_admin on profiles
  for update to authenticated using (is_company_admin()) with check (is_company_admin());

-- 2. Clients and contacts -----------------------------------------------------

create table clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  vat_number text,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table contacts (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  company text,
  client_id uuid references clients (id) on delete set null,
  function text,
  email text,
  phone text,
  is_active boolean not null default true,
  created_by uuid references profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);

create index on contacts (client_id);

alter table clients enable row level security;
alter table contacts enable row level security;

-- clients: readable by company staff, maintained by company admins.
create policy clients_select on clients
  for select to authenticated using (is_company_staff());
create policy clients_write on clients
  for all to authenticated using (is_company_admin()) with check (is_company_admin());

-- contacts: readable and addable by company staff; changed by an admin or by
-- the person who added the contact; deleted only by an admin (prefer is_active).
create policy contacts_select on contacts
  for select to authenticated using (is_company_staff());
create policy contacts_insert on contacts
  for insert to authenticated with check (is_company_staff());
create policy contacts_update on contacts
  for update to authenticated
  using (is_company_admin() or (is_company_staff() and created_by = auth.uid()))
  with check (is_company_admin() or (is_company_staff() and created_by = auth.uid()));
create policy contacts_delete on contacts
  for delete to authenticated using (is_company_admin());

-- 3. Projects: kind, client, risk register switch -----------------------------

alter table projects
  add column kind text not null default 'job' check (kind in ('job', 'team', 'client')),
  add column client_id uuid references clients (id),
  add column risks_enabled boolean not null default false;

-- Existing projects keep the risk register they already had.
update projects set risks_enabled = true;

-- A client project always belongs to a client.
alter table projects
  add constraint projects_client_kind_check check (kind <> 'client' or client_id is not null);

create index on projects (client_id);

-- Only company staff may create projects (was: any logged-in user).
drop policy projects_insert on projects;
create policy projects_insert on projects
  for insert to authenticated with check (is_company_staff());

-- 4. Project members linked to the address book -------------------------------

alter table project_members
  add column contact_id uuid references contacts (id) on delete set null;

create index on project_members (contact_id);
