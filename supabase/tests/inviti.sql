begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- Persone e squadre inventate
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'uno@example.com'),
  ('00000000-0000-0000-0000-000000000002', 'due@example.com');
insert into public.utenti (id, nome, squadra)
select '00000000-0000-0000-0000-000000000001', 'Presidente', id from public.squadre where nome = 'Squadra Uno';
create temp table codici (nome text, codice text);

select throws_ok($$ select interno.crea_invito('Doppio', ' UNO@example.com', null, false, false, null) $$,
  'Esiste già un accesso con questa email', 'non si invita chi ha già un accesso');
select throws_ok($$ select interno.crea_invito('Doppio', 'tre@example.com', id, false, false, null)
  from public.squadre where nome = 'Squadra Uno' $$,
  'Questa squadra ha già un presidente', 'non si invita per una squadra occupata');

insert into codici select 'primo', interno.crea_invito('Marta', 'due@esempio.example.com', id, true, false, null)
  from public.squadre where nome = 'Squadra Due';
insert into codici select 'secondo', interno.crea_invito('Marta', 'altra@example.com', id, true, false, null)
  from public.squadre where nome = 'Squadra Due';
select is((select public.invito_leggi(codice)->>'stato' from codici where nome = 'primo'), 'annullato',
  'un invito nuovo per la stessa squadra annulla quello di prima');
select is((select public.invito_leggi(codice)->>'stato' from codici where nome = 'secondo'), 'valido', 'e vale l''ultimo');
select is_empty('select * from interno.inviti i join codici c on to_jsonb(i)::text like ''%'' || c.codice || ''%''',
  'nella tabella il codice non c''è');

select is((select public.invito_prendi(codice)->>'email' from codici where nome = 'secondo'), 'altra@example.com', 'un invito si usa');
select is((select public.invito_prendi(codice) from codici where nome = 'secondo'), null, 'una volta sola');
select lives_ok($$ select public.invito_completa(id, '00000000-0000-0000-0000-000000000002')
  from interno.inviti where email = 'altra@example.com' $$, 'l''attivazione crea il profilo');
select results_eq($$ select nome, triumvirato, admin from public.utenti where id = '00000000-0000-0000-0000-000000000002' $$,
  $$ values ('Marta', true, false) $$, 'con i ruoli scritti nell''invito');

set local role anon;
select throws_ok($$ select public.invito_leggi('x') $$, '42501', null, 'senza accesso le funzioni degli inviti sono chiuse');
set local role authenticated;
select throws_ok($$ select public.invito_completa(1, '00000000-0000-0000-0000-000000000002') $$, '42501', null, 'anche a chi è entrato');
select throws_ok($$ select interno.crea_invito('X', 'x@example.com', null, true, true, null) $$, '42501', null,
  'e nessuno si invita da solo');

select * from finish();
rollback;
