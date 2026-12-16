-- Rules for the minutes editor (BUILD_PLAN.md §3.5, §3.9, Phase 5).
--
--   1. Editing an item's title keeps its linked action/risk title in sync.
--   2. Changing an item's type (e.g. Info -> Actie) creates or removes the
--      linked action/risk, but never throws away an action or risk that
--      already has follow-up.
--   3. Risk items only in projects with the risk register switched on.
--   4. Editors (not only admins) may delete items while the meeting is draft;
--      a deleted Actie/Risico item takes its action/risk with it.
--   5. Issuing minutes requires at least one attendee present and every action
--      raised in the meeting to have an owner and a due date; issued_at and
--      issued_by are stamped by the database.

-- 1. Keep linked titles in sync ---------------------------------------------------

create function minute_items_sync_titles()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update actions set title = new.title where origin_item_id = new.id and title is distinct from new.title;
  update risks set title = new.title where origin_item_id = new.id and title is distinct from new.title;
  return new;
end;
$$;

create trigger minute_items_sync_titles
  after update of title on minute_items
  for each row execute function minute_items_sync_titles();

-- 2. Type changes -----------------------------------------------------------------

create function minute_items_type_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if old.type = 'action' and new.type <> 'action' then
    if exists (
      select 1 from action_updates au join actions a on a.id = au.action_id where a.origin_item_id = old.id
    ) then
      raise exception 'This action already has follow-up and cannot change type';
    end if;
    delete from actions where origin_item_id = old.id;
  elsif old.type = 'risk' and new.type <> 'risk' then
    if exists (
      select 1 from risk_updates ru join risks r on r.id = ru.risk_id where r.origin_item_id = old.id
    ) then
      raise exception 'This risk already has follow-up and cannot change type';
    end if;
    delete from risks where origin_item_id = old.id;
  end if;
  return new;
end;
$$;

create trigger minute_items_type_change
  before update of type on minute_items
  for each row when (old.type is distinct from new.type)
  execute function minute_items_type_change();

-- The function from 002 creates the action/risk for the item's (new) type.
create trigger minute_items_type_change_create
  after update of type on minute_items
  for each row when (old.type is distinct from new.type and new.type in ('action', 'risk'))
  execute function minute_items_create_linked_rows();

-- 3. Risk items only where the risk register is on --------------------------------

create function minute_items_check_risk()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.type = 'risk' and not (
    select p.risks_enabled from meetings m join projects p on p.id = m.project_id where m.id = new.meeting_id
  ) then
    raise exception 'The risk register is switched off for this project';
  end if;
  return new;
end;
$$;

create trigger minute_items_check_risk
  before insert or update of type on minute_items
  for each row execute function minute_items_check_risk();

-- 4. Editors may delete items of a draft meeting ----------------------------------

-- A risk created from an item goes with the item (actions already cascade).
alter table risks drop constraint risks_origin_item_id_fkey;
alter table risks
  add constraint risks_origin_item_id_fkey
  foreign key (origin_item_id) references minute_items (id) on delete cascade;

drop policy minute_items_delete on minute_items;
create policy minute_items_delete on minute_items
  for delete to authenticated using (
    is_project_editor(project_id)
    and (
      (select status from meetings where id = meeting_id) = 'draft'
      or is_project_admin(project_id)
    )
  );

-- Deleting an item whose action/risk already has follow-up is refused.
create function minute_items_guard_delete()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (
    select 1 from action_updates au join actions a on a.id = au.action_id where a.origin_item_id = old.id
  ) or exists (
    select 1 from risk_updates ru join risks r on r.id = ru.risk_id where r.origin_item_id = old.id
  ) then
    raise exception 'This item''s action or risk already has follow-up and cannot be deleted';
  end if;
  return old;
end;
$$;

create trigger minute_items_guard_delete
  before delete on minute_items
  for each row execute function minute_items_guard_delete();

-- 5. Issuing minutes --------------------------------------------------------------

create function meetings_check_issue()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  missing text;
begin
  if old.status = 'draft' and new.status = 'issued' then
    if not exists (
      select 1 from meeting_attendees where meeting_id = new.id and attendance = 'present'
    ) then
      raise exception 'Cannot issue: no attendee is marked present';
    end if;

    select string_agg(a.ref, ', ' order by a.ref) into missing
    from actions a
    join minute_items mi on mi.id = a.origin_item_id
    where mi.meeting_id = new.id
      and (a.owner_member_id is null or a.due_date is null);
    if missing is not null then
      raise exception 'Cannot issue: actions without owner or due date: %', missing;
    end if;

    new.issued_at := now();
    new.issued_by := auth.uid();
  elsif old.status = 'issued' and new.status = 'draft' then
    new.issued_at := null;
    new.issued_by := null;
  end if;
  return new;
end;
$$;

create trigger meetings_check_issue
  before update of status on meetings
  for each row execute function meetings_check_issue();
