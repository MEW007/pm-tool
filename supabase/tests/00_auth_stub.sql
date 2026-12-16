-- Minimal stand-in for what Supabase provides, so migrations and RLS can be
-- tested on a plain local Postgres (16/17). Not applied to the live project.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'
);
-- Tests "log in" with: select set_config('app.uid', '<uuid>', false); set role authenticated;
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
-- Supabase grants table access to these roles by default; RLS does the filtering.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
