-- Meeting types and numbered agenda topics (BUILD_PLAN.md §3.9, §3.10, Phase 4c).
--
--   meeting_types        company-wide templates (Werfvergadering, Teammeeting, ...)
--   meeting_type_topics  default agenda of a type, numbered
--   series_topics        each series' own copy of the agenda, made when the series
--                        is created from a type; later template changes never
--                        touch existing series
--   minute_items.topic_no  the agenda topic an item belongs to
--
-- Topic numbers are stable: a new topic gets the next free number, a number can
-- never be changed afterwards and topics are never deleted, only deactivated.
-- Renaming a topic therefore never breaks existing minutes.

-- 1. Tables --------------------------------------------------------------------

create table meeting_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  project_kind text not null check (project_kind in ('job', 'team', 'client')),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table meeting_type_topics (
  meeting_type_id uuid not null references meeting_types (id) on delete cascade,
  topic_no int not null check (topic_no > 0),
  name text not null,
  sort int not null default 0,
  is_active boolean not null default true,
  primary key (meeting_type_id, topic_no)
);

alter table meeting_series
  add column meeting_type_id uuid references meeting_types (id);

create table series_topics (
  series_id uuid not null references meeting_series (id) on delete cascade,
  topic_no int not null check (topic_no > 0),
  name text not null,
  sort int not null default 0,
  is_active boolean not null default true,
  primary key (series_id, topic_no)
);

alter table minute_items
  add column topic_no int;

create index on meeting_series (meeting_type_id);

-- 2. Stable topic numbers ------------------------------------------------------

-- Next free number when none is given; sort defaults to the end of the list.
create function topics_set_number()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_table_name = 'meeting_type_topics' then
    if new.topic_no is null then
      select coalesce(max(topic_no), 0) + 1 into new.topic_no
      from meeting_type_topics where meeting_type_id = new.meeting_type_id;
    end if;
    if new.sort = 0 then
      select coalesce(max(sort), 0) + 10 into new.sort
      from meeting_type_topics where meeting_type_id = new.meeting_type_id;
    end if;
  else
    if new.topic_no is null then
      select coalesce(max(topic_no), 0) + 1 into new.topic_no
      from series_topics where series_id = new.series_id;
    end if;
    if new.sort = 0 then
      select coalesce(max(sort), 0) + 10 into new.sort
      from series_topics where series_id = new.series_id;
    end if;
  end if;
  return new;
end;
$$;

-- Postgres checks NOT NULL after BEFORE triggers, so an insert without a
-- topic_no gets its number here before the constraint is evaluated.
create trigger meeting_type_topics_set_number
  before insert on meeting_type_topics
  for each row execute function topics_set_number();
create trigger series_topics_set_number
  before insert on series_topics
  for each row execute function topics_set_number();

create function topics_keep_number()
returns trigger
language plpgsql
as $$
begin
  if new.topic_no is distinct from old.topic_no then
    raise exception 'Topic numbers cannot be changed (rename or deactivate the topic instead)';
  end if;
  return new;
end;
$$;

create trigger meeting_type_topics_keep_number
  before update on meeting_type_topics
  for each row execute function topics_keep_number();
create trigger series_topics_keep_number
  before update on series_topics
  for each row execute function topics_keep_number();

-- 3. A series created from a type gets a copy of the type's active topics ------

create function meeting_series_copy_topics()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.meeting_type_id is not null then
    insert into series_topics (series_id, topic_no, name, sort, is_active)
    select new.id, t.topic_no, t.name, t.sort, true
    from meeting_type_topics t
    where t.meeting_type_id = new.meeting_type_id and t.is_active;
  end if;
  return new;
end;
$$;

create trigger meeting_series_copy_topics
  after insert on meeting_series
  for each row execute function meeting_series_copy_topics();

-- 4. A minute item's topic must exist in its meeting's series ------------------

create function minute_items_check_topic()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.topic_no is not null and not exists (
    select 1
    from meetings m
    join series_topics st on st.series_id = m.series_id and st.topic_no = new.topic_no
    where m.id = new.meeting_id
  ) then
    raise exception 'Topic % does not exist in this meeting''s series', new.topic_no;
  end if;
  return new;
end;
$$;

create trigger minute_items_check_topic
  before insert or update of topic_no on minute_items
  for each row execute function minute_items_check_topic();

-- 5. Row Level Security --------------------------------------------------------

alter table meeting_types enable row level security;
alter table meeting_type_topics enable row level security;
alter table series_topics enable row level security;

-- Templates: readable by company staff, maintained by company admins. No delete
-- policies: deactivate instead (keeps old series and minutes understandable).
create policy meeting_types_select on meeting_types
  for select to authenticated using (is_company_staff());
create policy meeting_types_insert on meeting_types
  for insert to authenticated with check (is_company_admin());
create policy meeting_types_update on meeting_types
  for update to authenticated using (is_company_admin()) with check (is_company_admin());

create policy meeting_type_topics_select on meeting_type_topics
  for select to authenticated using (is_company_staff());
create policy meeting_type_topics_insert on meeting_type_topics
  for insert to authenticated with check (is_company_admin());
create policy meeting_type_topics_update on meeting_type_topics
  for update to authenticated using (is_company_admin()) with check (is_company_admin());

-- Series topics follow the series: members read, project admins maintain.
create policy series_topics_select on series_topics
  for select to authenticated using (
    is_project_member((select project_id from meeting_series where id = series_id))
  );
create policy series_topics_insert on series_topics
  for insert to authenticated with check (
    is_project_admin((select project_id from meeting_series where id = series_id))
  );
create policy series_topics_update on series_topics
  for update to authenticated
  using (is_project_admin((select project_id from meeting_series where id = series_id)))
  with check (is_project_admin((select project_id from meeting_series where id = series_id)));

-- 6. The seven confirmed meeting types (BUILD_PLAN.md §3.10) -------------------

insert into meeting_types (code, name, project_kind, sort) values
  ('WV', 'Werfvergadering', 'job', 10),
  ('PI', 'Projectoverleg intern', 'job', 20),
  ('SV', 'Startvergadering', 'job', 30),
  ('OV', 'Opleveringsvergadering', 'job', 40),
  ('TM', 'Teammeeting', 'team', 50),
  ('DO', 'Directieoverleg', 'team', 60),
  ('KO', 'Klantoverleg', 'client', 70)
on conflict (code) do nothing;

insert into meeting_type_topics (meeting_type_id, topic_no, name, sort)
select t.id, x.topic_no, x.name, x.topic_no * 10
from meeting_types t
join (values
  ('WV', 1, 'Veiligheid & werforganisatie'),
  ('WV', 2, 'Planning'),
  ('WV', 3, 'Leveringen & materiaal'),
  ('WV', 4, 'Uitvoering & technische punten'),
  ('WV', 5, 'Meerwerken & wijzigingen'),
  ('WV', 6, 'Keuring & oplevering (AREI)'),
  ('WV', 7, 'Varia'),
  ('PI', 1, 'Veiligheid'),
  ('PI', 2, 'Planning & bezetting'),
  ('PI', 3, 'Aankoop & materiaal'),
  ('PI', 4, 'Technische punten'),
  ('PI', 5, 'Budget & marge'),
  ('PI', 6, 'Meerwerken & facturatie'),
  ('PI', 7, 'Risico''s'),
  ('PI', 8, 'Varia'),
  ('SV', 1, 'Scope & contract'),
  ('SV', 2, 'Planning & mijlpalen'),
  ('SV', 3, 'Veiligheid & werforganisatie'),
  ('SV', 4, 'Contactpersonen & communicatie'),
  ('SV', 5, 'Documenten & plannen'),
  ('SV', 6, 'Varia'),
  ('OV', 1, 'Rondgang & opmerkingen'),
  ('OV', 2, 'Keuringsverslag (AREI)'),
  ('OV', 3, 'Documenten (as-built, schema''s, handleidingen)'),
  ('OV', 4, 'Openstaande punten & termijnen'),
  ('OV', 5, 'Varia'),
  ('TM', 1, 'Veiligheid'),
  ('TM', 2, 'Mededelingen'),
  ('TM', 3, 'Planning & werkverdeling'),
  ('TM', 4, 'Personeel (verlof, afwezigheden, aanwervingen)'),
  ('TM', 5, 'Voertuigen & gereedschap'),
  ('TM', 6, 'Opleiding & attesten (BA4/BA5, VCA)'),
  ('TM', 7, 'Varia'),
  ('DO', 1, 'Veiligheid & incidenten'),
  ('DO', 2, 'Cijfers (omzet, marge, orderboek)'),
  ('DO', 3, 'Projecten & offertes'),
  ('DO', 4, 'Personeel'),
  ('DO', 5, 'Investeringen'),
  ('DO', 6, 'Varia'),
  ('KO', 1, 'Lopende projecten'),
  ('KO', 2, 'Planning komende maanden'),
  ('KO', 3, 'Nieuwe aanvragen & offertes'),
  ('KO', 4, 'Onderhoudscontracten & periodieke keuringen'),
  ('KO', 5, 'Facturatie & betalingen'),
  ('KO', 6, 'Service & klachten'),
  ('KO', 7, 'Varia')
) as x (code, topic_no, name) on x.code = t.code
on conflict (meeting_type_id, topic_no) do nothing;
