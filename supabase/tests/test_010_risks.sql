-- Tests for 010_risks_decisions.sql. Runs after test_006..009 on the same database.
-- P2 ('...-002'): Sam = editor, Olga = member without editor rights (from test_009);
-- meeting TM-02 ('99999999-...-002') is draft; the register is switched on.

set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;

-- 1. Editors add risks in the register; the database numbers them ------------------
insert into risks (id, project_id, title, probability, impact)
values ('77777777-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'Levering transformator vertraagd', 3, 4),
       ('77777777-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'Asbest in bestaande kabelgoot', 2, 5);
do $$ begin
  assert (select ref from risks where id = '77777777-0000-0000-0000-000000000001') ~ '^R-\d{3}$', 'ref assigned';
  assert (select count(distinct ref) from risks where project_id = '00000000-0000-0000-0000-000000000002') =
         (select count(*) from risks where project_id = '00000000-0000-0000-0000-000000000002'), 'refs unique';
  assert (select score from risks where id = '77777777-0000-0000-0000-000000000001') = 12, 'score = probability x impact';
end $$;
-- a register risk cannot pretend to come from a minute item
do $$ declare ok boolean := false; begin
  begin insert into risks (project_id, title, probability, impact, origin_item_id)
    values ('00000000-0000-0000-0000-000000000002', 'Nep', 1, 1, '11111111-0000-0000-0000-000000000001');
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'origin_item_id cannot be set from the client';
end $$;

-- 2. Status only through follow-up --------------------------------------------------
do $$ declare ok boolean := false; begin
  begin update risks set status = 'closed' where id = '77777777-0000-0000-0000-000000000001';
  exception when raise_exception then ok := true; end;
  assert ok, 'direct status change refused';
end $$;
update risks set mitigation = 'Tweede leverancier vragen', probability = 4 where id = '77777777-0000-0000-0000-000000000001';

-- 3. Follow-up rules ------------------------------------------------------------------
insert into risk_updates (risk_id, meeting_id, comment, status_before, status_after, impact_after)
values ('77777777-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000002', 'Leverancier bevestigt week 12', 'closed', 'mitigating', 3);
do $$ begin
  assert (select status_before from risk_updates where comment = 'Leverancier bevestigt week 12') = 'open', 'status_before from the risk';
  assert (select created_by from risk_updates where comment = 'Leverancier bevestigt week 12') = 'aaaaaaaa-0000-0000-0000-000000000002', 'created_by = user';
  assert (select status || score from risks where id = '77777777-0000-0000-0000-000000000001') = 'mitigating12', 'status and impact applied (4 x 3)';
end $$;
do $$ declare ok boolean := false; begin
  begin insert into risk_updates (risk_id, status_after) values ('77777777-0000-0000-0000-000000000001', 'closed');
  exception when raise_exception then ok := true; end;
  assert ok, 'closing without a comment refused';
end $$;
insert into risk_updates (risk_id, comment, status_after) values ('77777777-0000-0000-0000-000000000001', 'Transformator geleverd', 'closed');
do $$ declare ok boolean := false; begin
  begin insert into risk_updates (risk_id, comment, status_after) values ('77777777-0000-0000-0000-000000000001', 'nogmaals', 'occurred');
  exception when raise_exception then ok := true; end;
  assert ok, 'closing a closed risk refused';
  ok := false;
  begin insert into risk_updates (risk_id, status_after) values ('77777777-0000-0000-0000-000000000001', 'open');
  exception when raise_exception then ok := true; end;
  assert ok, 'reopening without a comment refused';
end $$;
do $$ declare ok boolean := false; begin
  begin insert into risk_updates (risk_id, meeting_id, comment, status_after)
    values ('77777777-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000032', 'ander project', 'open');
  exception when raise_exception then ok := true; end;
  assert ok, 'meeting of another project refused';
end $$;
do $$ begin
  assert (select count(*) from v_risk_timeline where risk_id = '77777777-0000-0000-0000-000000000001') = 3, 'timeline: raised + 2 updates';
  assert (select series_code || '-' || meeting_number from v_risk_timeline
          where risk_id = '77777777-0000-0000-0000-000000000001' and comment = 'Leverancier bevestigt week 12') = 'TM-2', 'timeline names the meeting';
end $$;
reset role;

-- 4. Owners report outside a meeting; others without editor rights cannot -----------
update risks set owner_member_id = (select id from project_members where profile_id = 'aaaaaaaa-0000-0000-0000-000000000003' and project_id = '00000000-0000-0000-0000-000000000002')
  where id = '77777777-0000-0000-0000-000000000002';
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000003';
set role authenticated;
insert into risk_updates (risk_id, comment, status_after) values ('77777777-0000-0000-0000-000000000002', 'Staalname gepland', 'mitigating');
do $$ declare ok boolean := false; begin
  begin insert into risk_updates (risk_id, comment, status_after) values ('77777777-0000-0000-0000-000000000001', 'niet van mij', 'open');
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'non-owner without editor rights refused';
  ok := false;
  begin insert into risk_updates (risk_id, meeting_id, comment, status_after)
    values ('77777777-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000002', 'in vergadering', 'mitigating');
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'owner cannot record in a meeting without editor rights';
  ok := false;
  begin insert into risks (project_id, title, probability, impact) values ('00000000-0000-0000-0000-000000000002', 'x', 1, 1);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'only editors add risks';
end $$;
reset role;

-- 5. Register switched off ------------------------------------------------------------
update projects set risks_enabled = false where id = '00000000-0000-0000-0000-000000000002';
set app.uid = 'aaaaaaaa-0000-0000-0000-000000000002';
set role authenticated;
do $$ declare ok boolean := false; begin
  begin insert into risks (project_id, title, probability, impact) values ('00000000-0000-0000-0000-000000000002', 'Uit', 1, 1);
  exception when raise_exception then ok := true; end;
  assert ok, 'no risks where the register is switched off';
end $$;
reset role;
update projects set risks_enabled = true where id = '00000000-0000-0000-0000-000000000002';

-- 6. Decision log ---------------------------------------------------------------------
do $$ begin
  assert (select meeting_status from v_decision_log where title = 'Planning Q1 goedgekeurd') = 'draft', 'decision log shows the minutes status';
  assert (select meeting_id from v_decision_log where title = 'Planning Q1 goedgekeurd') = '99999999-0000-0000-0000-000000000002', 'decision log links the meeting';
end $$;

select 'test_010_risks: all assertions passed' as result;
