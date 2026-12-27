-- Risk register and decision log (BUILD_PLAN.md Phase 7).
--
--   1. risks: editors add risks directly in the register (not only through a
--      Risico item in the minutes); the database assigns the ref (R-001) and
--      refuses risks where the register is switched off.
--   2. risk_updates: same rules as action follow-up (009): status_before and
--      created_by filled by the database; closing a risk (closed / occurred)
--      and reopening one need a comment; an update in a meeting needs that
--      meeting to be draft and in the same project; the owner may report on
--      his own risk outside a meeting.
--   3. A risk's status changes only through a follow-up update.
--   4. v_risk_timeline: the life of a risk across meetings.
--   5. v_decision_log gains meeting_id, meeting_status and series_subject.

-- 1. Risks added in the register ---------------------------------------------------

create function risks_prepare()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  next_no int;
begin
  if not (select risks_enabled from projects where id = new.project_id) then
    raise exception 'The risk register is switched off for this project';
  end if;
  if new.ref is null then
    -- serialise numbering per project, so two people adding a risk at once get different refs
    perform pg_advisory_xact_lock(hashtext('risks_ref'), hashtext(new.project_id::text));
    select coalesce(max(substring(ref from 3)::int), 0) + 1 into next_no
    from risks where project_id = new.project_id;
    new.ref := 'R-' || lpad(next_no::text, 3, '0');
  end if;
  return new;
end;
$$;

create trigger risks_prepare
  before insert on risks
  for each row execute function risks_prepare();

create policy risks_insert on risks
  for insert to authenticated with check (is_project_editor(project_id) and origin_item_id is null);

-- 2. Risk follow-up ----------------------------------------------------------------

create function risk_updates_prepare()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  r risks%rowtype;
  m_status text;
  m_project uuid;
  has_comment boolean := nullif(trim(coalesce(new.comment, '')), '') is not null;
begin
  select * into r from risks where id = new.risk_id;
  if not found then
    raise exception 'Risk not found';
  end if;

  new.status_before := r.status;
  new.created_by := coalesce(auth.uid(), new.created_by);

  if new.meeting_id is not null then
    select status, project_id into m_status, m_project from meetings where id = new.meeting_id;
    if m_project is distinct from r.project_id then
      raise exception 'The meeting belongs to another project';
    end if;
    if m_status <> 'draft' then
      raise exception 'Follow-up can only be recorded in a draft meeting';
    end if;
  end if;

  if r.status in ('closed', 'occurred') and new.status_after in ('closed', 'occurred') then
    raise exception 'This risk is already closed; reopen it first';
  end if;

  if not has_comment then
    if new.status_after in ('closed', 'occurred') then
      raise exception 'Closing a risk requires a comment';
    end if;
    if r.status in ('closed', 'occurred') then
      raise exception 'Reopening a risk requires a comment';
    end if;
  end if;

  return new;
end;
$$;

create trigger risk_updates_prepare
  before insert on risk_updates
  for each row execute function risk_updates_prepare();

-- Same as in 002, but it marks its own update of the risk for the guard below.
create or replace function risk_updates_apply()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform set_config('pmtool.via_update', 'on', true);
  update risks
  set
    status = new.status_after,
    probability = coalesce(new.probability_after, probability),
    impact = coalesce(new.impact_after, impact)
  where id = new.risk_id;
  perform set_config('pmtool.via_update', 'off', true);
  return new;
end;
$$;

create function is_risk_owner(p_risk_id uuid)
returns boolean
language sql stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from risks r
    join project_members m on m.id = r.owner_member_id
    where r.id = p_risk_id and m.profile_id = auth.uid() and m.is_active
  );
$$;

drop policy risk_updates_insert on risk_updates;
create policy risk_updates_insert on risk_updates
  for insert to authenticated with check (
    is_project_editor((select project_id from risks where id = risk_id))
    or (meeting_id is null and is_risk_owner(risk_id))
  );

-- 3. Status only through follow-up ---------------------------------------------------

create function risks_guard_direct_changes()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if coalesce(current_setting('pmtool.via_update', true), 'off') <> 'on'
     and new.status is distinct from old.status then
    raise exception 'Change a risk''s status through a follow-up update';
  end if;
  return new;
end;
$$;

create trigger risks_guard_direct_changes
  before update on risks
  for each row execute function risks_guard_direct_changes();

-- 4. Timeline ------------------------------------------------------------------------

create view v_risk_timeline
with (security_invoker = true)
as
select
  r.id as risk_id,
  mi.meeting_id,
  ms.code as series_code,
  m.number as meeting_number,
  m.meeting_date,
  'raised' as event_type,
  null::text as comment,
  null::text as status_before,
  'open' as status_after,
  null::int as probability_after,
  null::int as impact_after,
  r.created_at
from risks r
left join minute_items mi on mi.id = r.origin_item_id
left join meetings m on m.id = mi.meeting_id
left join meeting_series ms on ms.id = m.series_id

union all

select
  ru.risk_id,
  ru.meeting_id,
  ms.code,
  m.number,
  m.meeting_date,
  'update',
  ru.comment,
  ru.status_before,
  ru.status_after,
  ru.probability_after,
  ru.impact_after,
  ru.created_at
from risk_updates ru
left join meetings m on m.id = ru.meeting_id
left join meeting_series ms on ms.id = m.series_id

order by risk_id, created_at;

-- 5. Decision log: add the meeting (for a link) and whether its minutes are issued -------

create or replace view v_decision_log
with (security_invoker = true)
as
select
  mi.id as minute_item_id,
  mi.project_id,
  mi.ref,
  mi.title,
  mi.body,
  mi.related_action_id,
  ms.code as series_code,
  m.number as meeting_number,
  m.meeting_date,
  mi.created_by,
  mi.created_at,
  mi.meeting_id,
  m.status as meeting_status,
  ms.subject as series_subject
from minute_items mi
join meetings m on m.id = mi.meeting_id
join meeting_series ms on ms.id = m.series_id
where mi.type = 'decision'
order by mi.created_at desc;
