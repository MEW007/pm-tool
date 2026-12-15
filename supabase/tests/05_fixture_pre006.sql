-- State of a development database before 006: real logins linked to projects.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ward@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'sam@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'olga@example.com');
-- Ward administers the demo project; Sam is editor of a second project.
update project_members set profile_id = 'aaaaaaaa-0000-0000-0000-000000000001'
  where id = '00000000-0000-0000-0000-000000000011';
insert into projects (id, code, name) values ('00000000-0000-0000-0000-000000000002', 'P2', 'Second project');
insert into project_members (project_id, profile_id, name, access_level)
  values ('00000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'Sam Staff', 'editor');
