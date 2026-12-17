-- Tests for 009_action_followup_rules.sql. Runs after test_006..008 on the same database.
-- From test_008: in P2 (Sam = editor) meeting TM-01 ('99999999-...-001', draft again) raised
-- action TM-01-01 (in progress, owner + due date set); meeting TM-02 ('99999999-...-002') is draft.

create temp table a9 as
select a.id as action_id
from actions a join minute_items i on i.id = a.origin_item_id
where i.id = '11111111-0000-0000-0000-000000000001';
grant select on a9 to authenticated;

set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;

-- 1. Before-values and author come from the database ----------------------------
insert into action_updates (action_id, meeting_id, comment, status_before, status_after, due_before, created_by)
select action_id, '99999999-0000-0000-0000-000000000002', 'nog bezig', 'done', 'in_progress', date '2000-01-01', 'aaaaaaaa-0000-0000-0000-000000000001'
from a9;
do $$ begin
  assert (select status_before from action_updates where comment = 'nog bezig') = 'in_progress', 'status_before taken from the action, not from the client';
  assert (select due_before from action_updates where comment = 'nog bezig') = current_date + 14, 'due_before taken from the action';
  assert (select created_by from action_updates where comment = 'nog bezig') = 'aaaaaaaa-0000-0000-0000-000000000002', 'created_by = logged-in user';
end $$;

-- 2. Moving the due date needs a reason ------------------------------------------
do $$ declare ok boolean := false; begin
  begin insert into action_updates (action_id, meeting_id, status_after, due_after)
    select action_id, '99999999-0000-0000-0000-000000000002', 'in_progress', current_date + 30 from a9;
  exception when raise_exception then ok := true; end;
  assert ok, 'moving the due date without a reason is refused';
end $$;
insert into action_updates (action_id, meeting_id, comment, status_after, due_after)
select action_id, '99999999-0000-0000-0000-000000000002', 'leverancier later', 'in_progress', current_date + 30 from a9;
do $$ begin
  assert (select due_date from actions where id = (select action_id from a9)) = current_date + 30, 'due date moved with a reason';
end $$;

-- 3. Closing needs a comment; closing twice is refused; reopening needs a comment --
do $$ declare ok boolean := false; begin
  begin insert into action_updates (action_id, meeting_id, status_after)
    select action_id, '99999999-0000-0000-0000-000000000002', 'done' from a9;
  exception when raise_exception then ok := true; end;
  assert ok, 'closing without a comment is refused';
end $$;
insert into action_updates (action_id, meeting_id, comment, status_after)
select action_id, '99999999-0000-0000-0000-000000000002', 'planning verstuurd', 'done' from a9;
do $$ declare ok boolean := false; begin
  assert (select status from actions where id = (select action_id from a9)) = 'done', 'action closed';
  assert (select closed_in_meeting_id from actions where id = (select action_id from a9)) = '99999999-0000-0000-0000-000000000002', 'closed in this meeting';
  assert (select closed_on from actions where id = (select action_id from a9)) = current_date, 'closed today';
  begin insert into action_updates (action_id, meeting_id, comment, status_after)
    select action_id, '99999999-0000-0000-0000-000000000002', 'nogmaals', 'cancelled' from a9;
  exception when raise_exception then ok := true; end;
  assert ok, 'closing an already closed action is refused';
  ok := false;
  begin insert into action_updates (action_id, meeting_id, status_after)
    select action_id, '99999999-0000-0000-0000-000000000002', 'open' from a9;
  exception when raise_exception then ok := true; end;
  assert ok, 'reopening without a comment is refused';
end $$;
insert into action_updates (action_id, meeting_id, comment, status_after)
select action_id, '99999999-0000-0000-0000-000000000002', 'klant wil extra variant', 'open' from a9;
do $$ begin
  assert (select status from actions where id = (select action_id from a9)) = 'open', 'reopened with a comment';
  assert (select closed_in_meeting_id from actions where id = (select action_id from a9)) is null, 'close fields cleared on reopen';
  assert (select count(*) from action_updates where action_id = (select action_id from a9) and meeting_id = '99999999-0000-0000-0000-000000000002') >= 4, 'every step traceable to meeting TM-02';
end $$;

-- 4. No direct status edits; agreed due date only via follow-up once issued ------
do $$ declare ok boolean := false; n int; begin
  begin update actions set status = 'done' where id = (select action_id from a9);
  exception when raise_exception then ok := true; end;
  assert ok, 'direct status change refused';
  update actions set title = 'Planning Q1 opmaken (v2)', priority = 'high' where id = (select action_id from a9);
  get diagnostics n = row_count;
  assert n = 1, 'other fields stay directly editable';
end $$;
reset role;
-- issue TM-01 (its action has owner and due date, Sam is present)
update meetings set status = 'issued' where id = '99999999-0000-0000-0000-000000000001';
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;
do $$ declare ok boolean := false; begin
  begin update actions set due_date = current_date + 60 where id = (select action_id from a9);
  exception when raise_exception then ok := true; end;
  assert ok, 'due date from issued minutes cannot be edited directly';
  ok := false;
  begin insert into action_updates (action_id, meeting_id, comment, status_after)
    select action_id, '99999999-0000-0000-0000-000000000001', 'te laat', 'in_progress' from a9;
  exception when raise_exception then ok := true; end;
  assert ok, 'no follow-up recorded in issued minutes';
  ok := false;
  begin insert into action_updates (action_id, meeting_id, comment, status_after)
    select action_id, '00000000-0000-0000-0000-000000000032', 'fout project', 'in_progress' from a9;
  exception when raise_exception then ok := true; end;
  assert ok, 'no follow-up recorded in a meeting of another project';
end $$;
-- outside a meeting is allowed (meeting_id null)
insert into action_updates (action_id, comment, status_after)
select action_id, 'telefonisch opgevolgd', 'in_progress' from a9;
do $$ begin
  assert (select status from actions where id = (select action_id from a9)) = 'in_progress', 'follow-up outside a meeting';
end $$;

-- 5. First due date of a new action is a normal edit -----------------------------
insert into minute_items (id, project_id, meeting_id, type, title, topic_no)
  values ('11111111-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000002', 'action', 'Nieuwe actie', 3);
do $$ declare n int; begin
  update actions set due_date = current_date + 7 where origin_item_id = '11111111-0000-0000-0000-000000000009';
  get diagnostics n = row_count;
  assert n = 1, 'first due date set directly';
  update actions set due_date = current_date + 8 where origin_item_id = '11111111-0000-0000-0000-000000000009';
  get diagnostics n = row_count;
  assert n = 1, 'due date still editable while its minutes are draft';
end $$;

-- 6. Decisions refer to actions of the same project ------------------------------
insert into minute_items (project_id, meeting_id, type, title, topic_no, related_action_id)
select '00000000-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000002', 'decision', 'Planning Q1 goedgekeurd', 3, action_id from a9;
reset role;
do $$ declare ok boolean := false; begin
  begin insert into minute_items (project_id, meeting_id, type, title, related_action_id)
    select '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000032', 'decision', 'Kruisverwijzing', action_id from a9;
  exception when raise_exception then ok := true; end;
  assert ok, 'decision cannot refer to an action of another project';
end $$;

-- 7. The owner may report outside a meeting, without editor rights ---------------
-- Olga joins P2 as a member without editor rights.
insert into project_members (project_id, profile_id, name)
  values ('00000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003', 'Olga Observer');
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000003';
set role authenticated;
do $$ declare ok boolean := false; begin
  begin insert into action_updates (action_id, comment, status_after) select action_id, 'niet van mij', 'in_progress' from a9;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'a member who is not the owner cannot record follow-up';
end $$;
reset role;
update actions set owner_member_id = (select id from project_members where profile_id = 'aaaaaaaa-0000-0000-0000-000000000003')
  where id = (select action_id from a9);
set role authenticated;
insert into action_updates (action_id, comment, status_after) select action_id, 'bestelling geplaatst', 'in_progress' from a9;
do $$ declare ok boolean := false; begin
  assert (select count(*) from action_updates where comment = 'bestelling geplaatst') = 1, 'owner records follow-up outside a meeting';
  begin insert into action_updates (action_id, meeting_id, comment, status_after)
    select action_id, '99999999-0000-0000-0000-000000000002', 'in de vergadering', 'in_progress' from a9;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'only editors record follow-up in a meeting';
end $$;
reset role;

select 'test_009_action_followup: all assertions passed' as result;
