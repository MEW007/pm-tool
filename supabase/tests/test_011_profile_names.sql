-- Tests for 011_profile_names.sql. Runs after test_006..010 on the same database.
-- Ward (-001) = company admin; Sam (-002) = staff, member of P2 and J1; Olga (-003) member of P2.

set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;
select set_profile_name('aaaaaaaa-0000-0000-0000-000000000002', '  Sam Peeters ');
do $$ begin
  assert (select full_name from profiles where id = 'aaaaaaaa-0000-0000-0000-000000000002') = 'Sam Peeters', 'own name saved, trimmed';
  assert (select count(*) from project_members where profile_id = 'aaaaaaaa-0000-0000-0000-000000000002' and name <> 'Sam Peeters') = 0,
    'name copied to all own team rows';
end $$;
do $$ declare ok boolean := false; begin
  begin perform set_profile_name('aaaaaaaa-0000-0000-0000-000000000003', 'Gekaapt');
  exception when raise_exception then ok := true; end;
  assert ok, 'staff cannot rename someone else';
  ok := false;
  begin perform set_profile_name('aaaaaaaa-0000-0000-0000-000000000002', '   ');
  exception when raise_exception then ok := true; end;
  assert ok, 'empty name refused';
end $$;
reset role;

set app.uid = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select set_profile_name('aaaaaaaa-0000-0000-0000-000000000003', 'Olga Janssens', false);
do $$ begin
  assert (select full_name from profiles where id = 'aaaaaaaa-0000-0000-0000-000000000003') = 'Olga Janssens', 'admin names a colleague';
  assert (select name from project_members where profile_id = 'aaaaaaaa-0000-0000-0000-000000000003') = 'Olga Observer', 'team rows untouched when asked';
end $$;
reset role;

select 'test_011_profile_names: all assertions passed' as result;
