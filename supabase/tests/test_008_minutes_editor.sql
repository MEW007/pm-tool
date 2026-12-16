-- Tests for 008_minutes_editor_rules.sql. Runs after test_006/007 on the same database.
-- Sam is editor of P2 (series 'eeeeeeee-...-003', Teammeeting, created in test_007)
-- and admin of J1 (created in test_006 after 006, so risk register off).

-- Setup as superuser: Sam's member ids, a WV series in J1.
create temp table ids as
select
  (select id from project_members where project_id = '00000000-0000-0000-0000-000000000002' and profile_id = 'aaaaaaaa-0000-0000-0000-000000000002') as sam_p2,
  (select id from project_members where project_id = '00000000-0000-0000-0000-000000000004' and profile_id = 'aaaaaaaa-0000-0000-0000-000000000002') as sam_j1;
grant select on ids to authenticated;
insert into meeting_series (id, project_id, code, subject, meeting_type_id)
select 'eeeeeeee-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004', 'WV', 'Werfvergadering', id
from meeting_types where code = 'WV';

set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;

-- 1. Sam (editor) creates a meeting in P2; numbering from the trigger -------------
insert into meetings (id, project_id, series_id, meeting_date)
  values ('99999999-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000003', current_date);
insert into meeting_attendees (meeting_id, member_id, attendance)
  select '99999999-0000-0000-0000-000000000001', sam_p2, 'excused' from ids;
insert into minute_items (id, project_id, meeting_id, type, title, topic_no) values
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000001', 'info', 'Nieuwe collega op 1/2', 2),
  ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000001', 'action', 'Planning opmaken', 3);

do $$ declare n int; begin
  assert (select number from meetings where id = '99999999-0000-0000-0000-000000000001') = 1, 'first meeting of the series is number 1';
  assert (select ref from minute_items where id = '11111111-0000-0000-0000-000000000002') = 'TM-01-02', 'ref from series code';
  assert (select title from actions where origin_item_id = '11111111-0000-0000-0000-000000000002') = 'Planning opmaken', 'action created from the item';

  -- 2. Title sync
  update minute_items set title = 'Planning Q1 opmaken' where id = '11111111-0000-0000-0000-000000000002';
  assert (select title from actions where origin_item_id = '11111111-0000-0000-0000-000000000002') = 'Planning Q1 opmaken', 'action title follows the item';

  -- 3. Type changes
  update minute_items set type = 'info' where id = '11111111-0000-0000-0000-000000000002';
  assert (select count(*) from actions where origin_item_id = '11111111-0000-0000-0000-000000000002') = 0, 'Actie -> Info removes the fresh action';
  update minute_items set type = 'action' where id = '11111111-0000-0000-0000-000000000001';
  assert (select title from actions where origin_item_id = '11111111-0000-0000-0000-000000000001') = 'Nieuwe collega op 1/2', 'Info -> Actie creates an action';
  update minute_items set type = 'decision' where id = '11111111-0000-0000-0000-000000000002';
  assert (select type from minute_items where id = '11111111-0000-0000-0000-000000000002') = 'decision', 'Info -> Beslissing';
end $$;

-- 4. Issue validation ---------------------------------------------------------------
do $$ declare ok boolean := false; msg text; begin
  begin update meetings set status = 'issued' where id = '99999999-0000-0000-0000-000000000001';
  exception when raise_exception then ok := true; msg := sqlerrm; end;
  assert ok and msg like '%no attendee is marked present%', 'issue refused without a present attendee: ' || coalesce(msg, '-');
end $$;
update meeting_attendees set attendance = 'present' where meeting_id = '99999999-0000-0000-0000-000000000001';
do $$ declare ok boolean := false; msg text; begin
  begin update meetings set status = 'issued' where id = '99999999-0000-0000-0000-000000000001';
  exception when raise_exception then ok := true; msg := sqlerrm; end;
  assert ok and msg like '%actions without owner or due date: TM-01-01%', 'issue refused, names the action: ' || coalesce(msg, '-');
end $$;
update actions set owner_member_id = (select sam_p2 from ids), due_date = current_date + 14
  where origin_item_id = '11111111-0000-0000-0000-000000000001';
update meetings set status = 'issued' where id = '99999999-0000-0000-0000-000000000001';
do $$ declare n int; begin
  assert (select status from meetings where id = '99999999-0000-0000-0000-000000000001') = 'issued', 'issued';
  assert (select issued_by from meetings where id = '99999999-0000-0000-0000-000000000001') = 'aaaaaaaa-0000-0000-0000-000000000002', 'issued_by stamped';
  assert (select issued_at from meetings where id = '99999999-0000-0000-0000-000000000001') is not null, 'issued_at stamped';
  -- issued minutes are frozen for an editor
  update minute_items set title = 'na uitgifte' where id = '11111111-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, 'editor cannot change items of issued minutes';
  delete from minute_items where id = '11111111-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  assert n = 0, 'editor cannot delete items of issued minutes';
end $$;

-- 5. Delete while draft (editor) and follow-up guard ---------------------------------
insert into meetings (id, project_id, series_id, meeting_date)
  values ('99999999-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000003', current_date + 7);
insert into minute_items (id, project_id, meeting_id, type, title, topic_no) values
  ('11111111-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000002', 'action', 'Typfout', 3);
do $$ declare n int; ok boolean := false; begin
  assert (select number from meetings where id = '99999999-0000-0000-0000-000000000002') = 2, 'second meeting is number 2';
  assert (select count(*) from meeting_attendees where meeting_id = '99999999-0000-0000-0000-000000000002' and attendance = 'present') = 1, 'attendees copied from the previous meeting';
  delete from minute_items where id = '11111111-0000-0000-0000-000000000003';
  get diagnostics n = row_count;
  assert n = 1, 'editor deletes an item of a draft meeting';
  assert (select count(*) from actions where origin_item_id = '11111111-0000-0000-0000-000000000003') = 0, 'its action is gone too';
end $$;
-- an action with follow-up cannot lose its item or its type
insert into action_updates (action_id, meeting_id, comment, status_before, status_after)
  select id, '99999999-0000-0000-0000-000000000002', 'gestart', 'open', 'in_progress'
  from actions where origin_item_id = '11111111-0000-0000-0000-000000000001';
reset role;
update meetings set status = 'draft' where id = '99999999-0000-0000-0000-000000000001';
do $$ begin
  assert (select issued_at from meetings where id = '99999999-0000-0000-0000-000000000001') is null, 'reopening clears issued_at';
end $$;
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;
do $$ declare ok boolean := false; begin
  begin update minute_items set type = 'info' where id = '11111111-0000-0000-0000-000000000001';
  exception when raise_exception then ok := true; end;
  assert ok, 'action with follow-up cannot change type';
  ok := false;
  begin delete from minute_items where id = '11111111-0000-0000-0000-000000000001';
  exception when raise_exception then ok := true; end;
  assert ok, 'item whose action has follow-up cannot be deleted';
end $$;

-- 6. Risk items only with the risk register on (J1 has it off) ------------------------
insert into meetings (id, project_id, series_id, meeting_date)
  values ('99999999-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004', 'eeeeeeee-0000-0000-0000-000000000004', current_date);
do $$ declare ok boolean := false; begin
  begin insert into minute_items (project_id, meeting_id, type, title, topic_no)
    values ('00000000-0000-0000-0000-000000000004', '99999999-0000-0000-0000-000000000003', 'risk', 'Levertijd kabels', 3);
  exception when raise_exception then ok := true; end;
  assert ok, 'no risk items while the risk register is off';
end $$;
update projects set risks_enabled = true where id = '00000000-0000-0000-0000-000000000004';
insert into minute_items (id, project_id, meeting_id, type, title, topic_no)
  values ('11111111-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004', '99999999-0000-0000-0000-000000000003', 'risk', 'Levertijd kabels', 3);
do $$ declare n int; begin
  assert (select count(*) from risks where origin_item_id = '11111111-0000-0000-0000-000000000004') = 1, 'risk created once the register is on';
  delete from minute_items where id = '11111111-0000-0000-0000-000000000004';
  get diagnostics n = row_count;
  assert n = 1 and (select count(*) from risks where origin_item_id = '11111111-0000-0000-0000-000000000004') = 0, 'deleting a risk item removes its fresh risk';
end $$;
reset role;

select 'test_008_minutes_editor: all assertions passed' as result;
