begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

-- Ogni tabella di "public" deve annotare le modifiche, tranne quelle scritte qui.
select is_empty($$
  select c.relname from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and c.relname not in ('parametri_definizioni') -- cambia solo con una modifica al codice
    and not exists (select from pg_trigger t where t.tgrelid = c.oid and t.tgfoid = 'interno.registra'::regproc
      and t.tgenabled = 'O')
$$, 'nessuna tabella sfugge al registro');

-- Persone e squadre inventate
insert into public.squadre (nome) values ('Squadra Uno');
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 3) n;
insert into public.utenti (id, nome, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', true),
  ('00000000-0000-0000-0000-000000000002', 'Presidente', false);
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
create temp table inizio as select coalesce(max(id), 0) id from interno.registro;
create temp table codici (codice text);
grant all on codici to authenticated;

set local role authenticated;
select lives_ok($$ select public.utente_modifica('00000000-0000-0000-0000-000000000002', 'Presidente', null, true, false, false) $$,
  'l''admin cambia un ruolo');
select public.utente_modifica('00000000-0000-0000-0000-000000000002', 'Presidente', null, true, false, false);
insert into codici select public.invito_crea('Marta', 'marta@example.com', null, false, false);
select throws_ok('select * from interno.registro', '42501', null, 'il registro non si legge direttamente');
select throws_ok('delete from interno.registro', '42501', null, 'e non si cancella');
reset role;

select is((select count(*)::int from interno.registro where id > (select id from inizio)), 1, 'il ruolo cambiato compare una volta sola');
select results_eq($$ select autore, tabella, azione, prima->>'triumvirato', dopo->>'triumvirato' from interno.registro
  where id > (select id from inizio) $$,
  $$ values ('00000000-0000-0000-0000-000000000001'::uuid, 'utenti', 'update', 'false', 'true') $$,
  'con autore, prima e dopo');

-- L'attivazione di un invito la fa il server, senza un utente collegato.
select set_config('request.jwt.claims', '', true);
select public.invito_completa((public.invito_prendi(codice)->>'id')::bigint, '00000000-0000-0000-0000-000000000003') from codici;
select results_eq($$ select autore, azione, dopo->>'nome' from interno.registro order by id desc limit 1 $$,
  $$ values ('00000000-0000-0000-0000-000000000001'::uuid, 'insert', 'Marta') $$, 'un nuovo accesso risulta di chi ha invitato');
select is_empty($$ select from interno.registro where (coalesce(prima, '{}') || coalesce(dopo, '{}'))::text like '%@%' $$,
  'nel registro non finiscono le email');

select set_config('interno.autore', '', true), set_config('interno.motivo', 'Prova', true);
update public.parametri set valore = 24 where stagione = 2027 and chiave = 'rosa_min';
select results_eq($$ select autore, prima->>'valore', dopo->>'valore', motivo from interno.registro order by id desc limit 1 $$,
  $$ values (null::uuid, '23', '24', 'Prova') $$, 'una modifica fatta nel database compare senza autore, con il motivo');
delete from public.utenti where nome = 'Marta';
select is((select azione || ' ' || (prima->>'nome') from interno.registro order by id desc limit 1), 'delete Marta',
  'anche una cancellazione resta scritta');

-- Nemmeno chi amministra il database lo cambia per sbaglio.
select throws_ok('update interno.registro set autore = null', 'Il registro non si modifica: una correzione è una nuova operazione',
  'una riga non si modifica');
select throws_ok('delete from interno.registro', 'Il registro non si modifica: una correzione è una nuova operazione', 'non si cancella');
select throws_ok('truncate interno.registro', 'Il registro non si modifica: una correzione è una nuova operazione', 'e il registro non si svuota');

create temp table prima_errore as select count(*) n from interno.registro;
do $$ begin
  update public.utenti set admin = false;
  raise exception 'annulla';
exception when others then null; end $$;
select is((select count(*) from interno.registro), (select n from prima_errore), 'un''operazione annullata non lascia righe');

select * from finish();
rollback;
