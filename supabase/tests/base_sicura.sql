begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

-- Oggetti inventati, creati come farebbe una modifica qualsiasi.
create table public.prova_tabella (id bigint generated always as identity primary key);
create function public.prova_funzione() returns int language sql as 'select 1';

select ok(not has_table_privilege('anon', 'public.prova_tabella', 'select'),
  'chi non ha fatto l''accesso non legge una tabella nuova');
select ok(not has_table_privilege('authenticated', 'public.prova_tabella', 'select'),
  'chi ha fatto l''accesso non legge una tabella nuova senza permesso');
select ok(not has_table_privilege('authenticated', 'public.prova_tabella', 'insert, update, delete, truncate'),
  'chi ha fatto l''accesso non modifica una tabella nuova senza permesso');
select ok(not has_function_privilege('anon', 'public.prova_funzione()', 'execute'),
  'chi non ha fatto l''accesso non esegue una funzione nuova');
select ok(not has_function_privilege('authenticated', 'public.prova_funzione()', 'execute'),
  'chi ha fatto l''accesso non esegue una funzione nuova senza permesso');
select ok(not has_schema_privilege('anon', 'interno', 'usage')
  and not has_schema_privilege('authenticated', 'interno', 'usage'),
  'lo schema interno è chiuso');

drop table public.prova_tabella;
drop function public.prova_funzione();

-- Valgono per tutte le tabelle presenti e future.
select is_empty(
  $$ select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity $$,
  'ogni tabella di public ha le regole di accesso attive');
select is_empty(
  $$ select table_name from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'anon' $$,
  'nessuna tabella è aperta a chi non ha fatto l''accesso');

select * from finish();
rollback;
