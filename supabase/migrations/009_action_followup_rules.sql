-- Action follow-up rules (BUILD_PLAN.md §3.5, Phase 6).
--
-- Every change of an action's status, and every change of a due date that was
-- already agreed in issued minutes, goes through action_updates, so it is
-- always traceable when and in which meeting it happened.
--
--   1. action_updates: status_before / due_before / created_by are filled by the
--      database (never trusted from the client); closing and reopening need a
--      comment; moving an existing due date needs a reason; an update recorded
--      in a meeting needs that meeting to be draft and in the same project.
--   2. actions: status (and the close fields) only change through an update;
--      the due date of an action from issued minutes only through an update.
--      Setting a first due date, or changing it while the minutes are still
--      draft, stays a direct edit (that is part of taking the minutes).
--   3. A decision item can only refer to an action of the same project.
--   4. The owner of an action may record follow-up on it outside a meeting
--      (Mijn acties), also without editor rights on the project.

-- 1. Prepare and validate follow-up updates --------------------------------------

create function action_updates_prepare()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  a actions%rowtype;
  m_status text;
  m_project uuid;
  has_comment boolean := nullif(trim(coalesce(new.comment, '')), '') is not null;
begin
  select * into a from actions where id = new.action_id;
  if not found then
    raise exception 'Action not found';
  end if;

  new.status_before := a.status;
  new.due_before := a.due_date;
  new.created_by := coalesce(auth.uid(), new.created_by);

  if new.meeting_id is not null then
    select status, project_id into m_status, m_project from meetings where id = new.meeting_id;
    if m_project is distinct from a.project_id then
      raise exception 'The meeting belongs to another project';
    end if;
    if m_status <> 'draft' then
      raise exception 'Follow-up can only be recorded in a draft meeting';
    end if;
  end if;

  if a.status in ('done', 'cancelled') and new.status_after in ('done', 'cancelled') then
    raise exception 'This action is already closed; reopen it first';
  end if;

  if not has_comment then
    if new.status_after in ('done', 'cancelled') then
      raise exception 'Closing an action requires a comment (closing action or decision)';
    end if;
    if a.status in ('done', 'cancelled') then
      raise exception 'Reopening an action requires a comment';
    end if;
    if a.due_date is not null and new.due_after is not null and new.due_after <> a.due_date then
      raise exception 'Moving the due date requires a reason';
    end if;
  end if;

  return new;
end;
$$;

create trigger action_updates_prepare
  before insert on action_updates
  for each row execute function action_updates_prepare();

-- 2. Status and agreed due dates only through follow-up --------------------------

-- Same as in 002, but it marks its own update of the action so the guard below
-- can tell it apart from a direct edit.
create or replace function action_updates_apply()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform set_config('pmtool.via_update', 'on', true);
  update actions
  set
    status = new.status_after,
    due_date = coalesce(new.due_after, due_date),
    closed_in_meeting_id = case
      when new.status_after in ('done', 'cancelled') then new.meeting_id
      else null
    end,
    closed_on = case
      when new.status_after in ('done', 'cancelled') then current_date
      else null
    end
  where id = new.action_id;
  perform set_config('pmtool.via_update', 'off', true);

  return new;
end;
$$;

create function actions_guard_direct_changes()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  origin_status text;
begin
  if coalesce(current_setting('pmtool.via_update', true), 'off') = 'on' then
    return new;
  end if;

  if new.status is distinct from old.status
     or new.closed_in_meeting_id is distinct from old.closed_in_meeting_id
     or new.closed_on is distinct from old.closed_on then
    raise exception 'Change an action''s status through a follow-up update';
  end if;

  if old.due_date is not null and new.due_date is distinct from old.due_date then
    select m.status into origin_status
    from minute_items i
    join meetings m on m.id = i.meeting_id
    where i.id = new.origin_item_id;
    if origin_status = 'issued' then
      raise exception 'The due date was agreed in issued minutes; move it through a follow-up update with a reason';
    end if;
  end if;

  return new;
end;
$$;

create trigger actions_guard_direct_changes
  before update on actions
  for each row execute function actions_guard_direct_changes();

-- 3. Decisions refer to actions of the same project -------------------------------

create function minute_items_check_related_action()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.related_action_id is not null and not exists (
    select 1
    from actions a
    join meetings m on m.id = new.meeting_id
    where a.id = new.related_action_id and a.project_id = m.project_id
  ) then
    raise exception 'The related action belongs to another project';
  end if;
  return new;
end;
$$;

create trigger minute_items_check_related_action
  before insert or update of related_action_id on minute_items
  for each row execute function minute_items_check_related_action();

-- 4. Owners report on their own actions --------------------------------------------

create function is_action_owner(p_action_id uuid)
returns boolean
language sql stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from actions a
    join project_members m on m.id = a.owner_member_id
    where a.id = p_action_id and m.profile_id = auth.uid() and m.is_active
  );
$$;

drop policy action_updates_insert on action_updates;
create policy action_updates_insert on action_updates
  for insert to authenticated with check (
    is_project_editor((select project_id from actions where id = action_id))
    or (meeting_id is null and is_action_owner(action_id))
  );
