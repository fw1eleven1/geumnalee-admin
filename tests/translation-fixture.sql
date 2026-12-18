-- Run only with psql in a NEW, empty, disposable PostgreSQL cluster.
\set ON_ERROR_STOP on
create role authenticated;
create role anon;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('app.uid',true),'')::uuid $$;
grant usage on schema auth to authenticated,anon;
\ir ../supabase/schema.sql
grant select on all tables in schema public to authenticated,anon;
\ir ../supabase/menu-translations.sql
set app.test_fixture='isolated';
\ir translations.sql
