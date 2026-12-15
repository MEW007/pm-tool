-- Tests for 006_company_basis.sql. Every block fails loudly (ON_ERROR_STOP).
-- Users: Ward = project admin before 006 -> company admin; Sam = editor -> staff;
-- Olga = existing profile without projects -> staff; Nina = signs up after 006 -> no role.

-- 1. Transition of existing data ------------------------------------------------
do $$ begin
  assert (select company_role from profiles where email = 'ward@example.com') = 'admin', 'Ward should become company admin';
  assert (select company_role from profiles where email = 'sam@example.com') = 'staff', 'Sam should become staff';
  assert (select company_role from profiles where email = 'olga@example.com') = 'staff', 'Olga should become staff';
  assert (select bool_and(risks_enabled) from projects), 'existing projects keep their risk register';
  assert (select count(*) from projects where kind = 'job') = 2, 'existing projects default to kind job';
end $$;
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-000000000004', 'nina@example.com');
do $$ begin
  assert (select company_role from profiles where email = 'nina@example.com') is null, 'new sign-ups get no company role';
end $$;
insert into clients (id, name) values ('cccccccc-0000-0000-0000-000000000001', 'Bouwbedrijf Y');

-- 2. anon sees nothing ----------------------------------------------------------
set app.uid = '';
set role anon;
do $$ begin
  assert (select count(*) from clients) = 0, 'anon must not read clients';
  assert (select count(*) from projects) = 0, 'anon must not read projects';
end $$;
reset role;

-- 3. Nina: logged in, no company role ---------------------------------------------
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000004';
set role authenticated;
do $$ declare ok boolean := false; begin
  assert (select count(*) from projects) = 0, 'no role: no projects';
  assert (select count(*) from clients) = 0, 'no role: no clients';
  begin insert into projects (code, name) values ('N1', 'Nina project'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'no role: cannot create projects';
  ok := false;
  begin insert into contacts (full_name) values ('X'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'no role: cannot add contacts';
  ok := false;
  begin update profiles set company_role = 'admin' where id = 'aaaaaaaa-0000-0000-0000-000000000004'; exception when raise_exception then ok := true; end;
  assert ok, 'no role: cannot promote self';
end $$;
reset role;

-- 4. Ward: company admin -----------------------------------------------------------
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
do $$ declare n int; ok boolean := false; begin
  assert (select count(*) from projects) = 2, 'company admin reads all projects';
  assert (select count(*) from project_members where project_id = '00000000-0000-0000-0000-000000000002') = 1, 'company admin reads members of P2';
  assert (select count(*) from v_open_actions) >= 1, 'company admin reads open actions through the view';
  update projects set name = 'renamed' where id = '00000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  assert n = 0, 'company admin must NOT edit a project he is not admin of';
  update projects set description = 'still project admin here' where id = '00000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 1, 'project admin rights unchanged';
  begin insert into projects (code, name, kind) values ('K0', 'Klant zonder klant', 'client'); exception when check_violation then ok := true; end;
  assert ok, 'client project requires a client';
end $$;
insert into clients (name) values ('Installatiebedrijf Z');
insert into projects (id, code, name, kind, client_id)
  values ('00000000-0000-0000-0000-000000000003', 'KY', 'Klant: Bouwbedrijf Y', 'client', 'cccccccc-0000-0000-0000-000000000001');
update profiles set company_role = 'staff' where email = 'nina@example.com';
do $$ begin
  assert (select company_role from profiles where email = 'nina@example.com') = 'staff', 'admin can assign roles';
  assert (select count(*) from clients) = 2, 'admin adds clients';
end $$;
reset role;

-- 5. Sam: staff -------------------------------------------------------------------
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;
do $$ declare n int; ok boolean := false; begin
  assert (select count(*) from projects) = 1, 'staff only sees projects he is a member of';
  assert (select count(*) from actions where project_id = '00000000-0000-0000-0000-000000000001') = 0, 'staff sees no actions of other projects';
  assert (select count(*) from v_open_actions) = 0, 'view respects RLS for staff';
  assert (select count(*) from clients) = 2, 'staff reads clients';
  begin insert into clients (name) values ('Sneaky'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'staff cannot add clients';
  ok := false;
  begin update profiles set company_role = 'admin' where id = 'aaaaaaaa-0000-0000-0000-000000000002'; exception when raise_exception then ok := true; end;
  assert ok, 'staff cannot promote self';
end $$;
insert into contacts (full_name, company) values ('Arne Architect', 'Studio A');
do $$ declare n int; begin
  update contacts set phone = '0470 00 00 00' where full_name = 'Arne Architect';
  get diagnostics n = row_count;
  assert n = 1, 'staff edits a contact he added';
end $$;
-- Staff creates a job project and bootstraps himself as its admin (no RETURNING).
insert into projects (id, code, name) values ('00000000-0000-0000-0000-000000000004', 'J1', 'Werf 1');
insert into project_members (project_id, profile_id, name, access_level)
  values ('00000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000002', 'Sam Staff', 'admin');
do $$ begin
  assert (select count(*) from projects) = 2, 'staff sees the project he created';
end $$;
reset role;

-- 6. Olga: staff, adds nothing, cannot edit Sam's contact ---------------------------
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000003';
set role authenticated;
do $$ declare n int; begin
  assert (select count(*) from projects) = 0, 'staff without memberships sees no projects';
  assert (select count(*) from contacts) = 1, 'staff reads the address book';
  update contacts set phone = 'x' where full_name = 'Arne Architect';
  get diagnostics n = row_count;
  assert n = 0, 'staff cannot edit a contact someone else added';
end $$;
reset role;

-- 7. Ward (admin) can edit any contact ---------------------------------------------
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
do $$ declare n int; begin
  update contacts set company = 'Studio A bv' where full_name = 'Arne Architect';
  get diagnostics n = row_count;
  assert n = 1, 'company admin edits any contact';
  assert (select count(*) from projects) = 4, 'company admin sees all 4 projects';
end $$;
reset role;

select 'test_006_company: all assertions passed' as result;
