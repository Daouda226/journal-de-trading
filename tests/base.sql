-- Test des règles de sécurité sur un PostgreSQL vide : psql -v ON_ERROR_STOP=1 -f tests/base.sql
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema storage;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id serial, bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n, '/'))[1:cardinality(string_to_array(n, '/')) - 1] $$;
grant usage on schema auth, storage, public to anon, authenticated, service_role;
grant all on storage.objects to authenticated; grant usage on sequence storage.objects_id_seq to authenticated;
\ir ../supabase/migrations/20261229000000_journal.sql
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');

set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into trades(actif, sens, date, resu, photo) values ('Or', 'achat', '2026-12-29T14:00', 'gagne', '00000000-0000-0000-0000-00000000000a/x.jpg');
insert into regles(sim) values (70) on conflict (user_id) do update set sim = 70;
insert into storage.objects(bucket_id, name) values ('graphiques', '00000000-0000-0000-0000-00000000000a/x.jpg');
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ declare n int; begin
  assert (select count(*) from trades) = 0, 'B voit les trades de A';
  assert (select count(*) from regles) = 0, 'B voit les règles de A';
  assert (select count(*) from storage.objects) = 0, 'B voit les photos de A';
  update trades set actif = 'X'; get diagnostics n = row_count; assert n = 0, 'B modifie A';
  delete from trades; get diagnostics n = row_count; assert n = 0, 'B supprime A';
  delete from storage.objects; get diagnostics n = row_count; assert n = 0, 'B supprime une photo de A';
  begin insert into trades(user_id, actif, sens, date, resu) values ('00000000-0000-0000-0000-00000000000a', 'X', 'achat', now(), 'gagne'); raise 'B écrit chez A'; exception when insufficient_privilege then null; end;
  begin insert into trades(actif, sens, date, resu, photo) values ('X', 'achat', now(), 'gagne', '00000000-0000-0000-0000-00000000000a/x.jpg'); raise 'B utilise une photo de A'; exception when check_violation then null; end;
  begin insert into storage.objects(bucket_id, name) values ('graphiques', '00000000-0000-0000-0000-00000000000a/y.jpg'); raise 'B dépose chez A'; exception when insufficient_privilege then null; end;
  begin perform consommer_analyse('00000000-0000-0000-0000-00000000000b', 999); raise 'compteur appelable'; exception when insufficient_privilege then null; end;
  begin perform 1 from analyses_jour; raise 'compteur lisible'; exception when insufficient_privilege then null; end;
end $$;
set role anon;
do $$ begin begin perform 1 from trades; raise 'anonyme lit'; exception when insufficient_privilege then null; end; end $$;
set role service_role;
do $$ begin
  assert consommer_analyse('00000000-0000-0000-0000-00000000000a', 2); assert consommer_analyse('00000000-0000-0000-0000-00000000000a', 2);
  assert not consommer_analyse('00000000-0000-0000-0000-00000000000a', 2), 'limite non respectée';
end $$;
\echo Base : tests réussis
