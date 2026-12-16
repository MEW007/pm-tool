-- Tests for 007_meeting_types_topics.sql. Runs after test_006 on the same database.
-- Ward = company admin + project admin of DEMO; Sam = staff, editor of P2; Olga = staff without projects.

-- 1. Seeded templates ------------------------------------------------------------
do $$ begin
  assert (select count(*) from meeting_types) = 7, '7 meeting types seeded';
  assert (select string_agg(code || ':' || n, ' ' order by sort) from (
      select t.code, t.sort, count(x.*) as n
      from meeting_types t join meeting_type_topics x on x.meeting_type_id = t.id
      group by t.code, t.sort) s)
    = 'WV:7 PI:8 SV:6 OV:5 TM:7 DO:6 KO:7', 'topic counts per type match BUILD_PLAN §3.10';
  assert (select x.name from meeting_type_topics x join meeting_types t on t.id = x.meeting_type_id
          where t.code = 'WV' and x.topic_no = 3) = 'Leveringen & materiaal', 'WV topic 3 = Leveringen & materiaal';
  assert (select x.name from meeting_type_topics x join meeting_types t on t.id = x.meeting_type_id
          where t.code = 'PI' and x.topic_no = 4) = 'Technische punten', 'PI topic 4 = Technische punten';
end $$;

-- 2. Staff reads templates but cannot change them -----------------------------------
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;
do $$ declare n int; ok boolean := false; begin
  assert (select count(*) from meeting_types) = 7, 'staff reads meeting types';
  begin insert into meeting_types (code, name, project_kind) values ('XX', 'Sneaky', 'job'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'staff cannot add meeting types';
  update meeting_type_topics set name = 'hacked' where topic_no = 1;
  get diagnostics n = row_count;
  assert n = 0, 'staff cannot rename template topics';
end $$;
reset role;

-- 3. Company admin maintains templates; numbers are stable ---------------------------
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
insert into meeting_types (id, code, name, project_kind)
  values ('dddddddd-0000-0000-0000-000000000001', 'VV', 'Veiligheidsoverleg', 'team');
insert into meeting_type_topics (meeting_type_id, name) values
  ('dddddddd-0000-0000-0000-000000000001', 'Incidenten'),
  ('dddddddd-0000-0000-0000-000000000001', 'Inspecties');
do $$ declare ok boolean := false; n int; begin
  assert (select string_agg(topic_no::text || '=' || name, ', ' order by topic_no) from meeting_type_topics
          where meeting_type_id = 'dddddddd-0000-0000-0000-000000000001') = '1=Incidenten, 2=Inspecties', 'new topics get the next numbers';
  assert (select sort from meeting_type_topics where meeting_type_id = 'dddddddd-0000-0000-0000-000000000001' and topic_no = 2)
       > (select sort from meeting_type_topics where meeting_type_id = 'dddddddd-0000-0000-0000-000000000001' and topic_no = 1), 'new topics sort to the end';
  begin update meeting_type_topics set topic_no = 9 where meeting_type_id = 'dddddddd-0000-0000-0000-000000000001' and topic_no = 1;
  exception when raise_exception then ok := true; end;
  assert ok, 'a topic number cannot be changed';
  delete from meeting_type_topics where meeting_type_id = 'dddddddd-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, 'topics cannot be deleted (deactivate instead)';
  update meeting_type_topics set is_active = false where meeting_type_id = 'dddddddd-0000-0000-0000-000000000001' and topic_no = 2;
  get diagnostics n = row_count;
  assert n = 1, 'admin deactivates a topic';
end $$;

-- 4. A series created from a type copies the active topics ---------------------------
insert into meeting_series (id, project_id, code, subject, meeting_type_id)
select 'eeeeeeee-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'WV', 'Werfvergadering', id
from meeting_types where code = 'WV';
insert into meeting_series (id, project_id, code, subject, meeting_type_id)
  values ('eeeeeeee-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VV', 'Veiligheid', 'dddddddd-0000-0000-0000-000000000001');
do $$ declare n int; ok boolean := false; begin
  assert (select count(*) from series_topics where series_id = 'eeeeeeee-0000-0000-0000-000000000001') = 7, 'WV series got 7 topics';
  assert (select name from series_topics where series_id = 'eeeeeeee-0000-0000-0000-000000000001' and topic_no = 6) = 'Keuring & oplevering (AREI)', 'copied names and numbers';
  assert (select string_agg(name, ',') from series_topics where series_id = 'eeeeeeee-0000-0000-0000-000000000002') = 'Incidenten', 'only active topics are copied';
  -- project admin renames a topic in his own series; the template stays as it was
  update series_topics set name = 'Planning & voortgang' where series_id = 'eeeeeeee-0000-0000-0000-000000000001' and topic_no = 2;
  assert (select x.name from meeting_type_topics x join meeting_types t on t.id = x.meeting_type_id where t.code = 'WV' and x.topic_no = 2) = 'Planning', 'template unchanged by a series rename';
  -- project admin adds a series topic: next number
  insert into series_topics (series_id, name) values ('eeeeeeee-0000-0000-0000-000000000001', 'Nutsmaatschappijen');
  assert (select topic_no from series_topics where series_id = 'eeeeeeee-0000-0000-0000-000000000001' and name = 'Nutsmaatschappijen') = 8, 'added series topic gets number 8';
  begin update series_topics set topic_no = 20 where series_id = 'eeeeeeee-0000-0000-0000-000000000001' and topic_no = 8;
  exception when raise_exception then ok := true; end;
  assert ok, 'series topic number cannot be changed';
end $$;
-- a series without a type simply has no topics
do $$ begin
  assert (select count(*) from series_topics where series_id = '00000000-0000-0000-0000-000000000021') = 0, 'existing series (WPM) has no topics';
end $$;

-- 5. Minute items must point to an existing topic of their series --------------------
insert into meetings (id, project_id, series_id, meeting_date)
  values ('ffffffff-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', current_date);
insert into minute_items (project_id, meeting_id, type, title, topic_no)
  values ('00000000-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000001', 'info', 'Kraan geleverd', 3);
insert into minute_items (project_id, meeting_id, type, title)
  values ('00000000-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000001', 'info', 'Zonder topic');
do $$ declare ok boolean := false; begin
  assert (select topic_no from minute_items where title = 'Kraan geleverd') = 3, 'item stored under topic 3';
  assert (select ref from minute_items where title = 'Kraan geleverd') = 'WV-01-01', 'refs still built from the series code';
  begin insert into minute_items (project_id, meeting_id, type, title, topic_no)
    values ('00000000-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000001', 'info', 'Fout topic', 99);
  exception when raise_exception then ok := true; end;
  assert ok, 'topic 99 does not exist in this series';
  ok := false;
  begin insert into minute_items (project_id, meeting_id, type, title, topic_no)
    values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000032', 'info', 'Oude reeks', 1);
  exception when raise_exception then ok := true; end;
  assert ok, 'a series without topics accepts no topic number';
end $$;
reset role;

-- 6. Visibility of series topics follows project membership --------------------------
insert into meeting_series (id, project_id, code, subject, meeting_type_id)
select 'eeeeeeee-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'TM', 'Teammeeting', id
from meeting_types where code = 'TM';
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;
do $$ declare n int; begin
  assert (select count(*) from series_topics) = 7, 'Sam sees only the topics of his own project (P2 Teammeeting)';
  update series_topics set name = 'x' where series_id = 'eeeeeeee-0000-0000-0000-000000000003';
  get diagnostics n = row_count;
  assert n = 0, 'an editor cannot change series topics (project admin only)';
end $$;
reset role;
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000003';
set role authenticated;
do $$ begin
  assert (select count(*) from series_topics) = 0, 'Olga (no projects) sees no series topics';
  assert (select count(*) from meeting_types) = 8, 'Olga (staff) still reads the templates';
end $$;
reset role;

select 'test_007_meeting_types: all assertions passed' as result;
