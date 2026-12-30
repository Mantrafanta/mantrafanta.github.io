begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- Persone e giocatori inventati
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'), ('00000000-0000-0000-0000-000000000002', 'altro@example.com');
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false);
insert into public.giocatori (id, nome, reparto, ruoli, serie_a, nato_il) values
  (900001, 'Rossi', 'C', '{C}', 'Alfa', '2000-01-01'), (900002, 'Bianchi', 'D', '{DC}', 'Beta', null),
  (900003, 'Verdi', 'A', '{PC}', 'Beta', null);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.lista() returns jsonb language sql as $$ select '[
  {"id": 900001, "nome": "Rossi A.", "reparto": "C", "ruoli": ["C", "T"], "serie_a": "Gamma", "fvm": 41},
  {"id": 900002, "nome": "Bianchi", "reparto": "D", "ruoli": ["DC"], "serie_a": "Beta", "fvm": 10},
  {"id": 900009, "nome": "Nuovo", "reparto": "P", "ruoli": ["POR"], "serie_a": "Alfa", "fvm": 0}]'::jsonb $$;
create function pg_temp.carica(p_lista jsonb, p_momento text default null, p_data date default null) returns int
language sql as $$ select public.lista_importa('lista.xlsx', repeat('a', 64), p_lista, p_momento, p_data) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok('select pg_temp.carica(pg_temp.lista())', '42501', null, 'senza accesso non si carica');
set local role authenticated;
select pg_temp.entra(2);
select throws_ok('select pg_temp.carica(pg_temp.lista())', '42501', null, 'chi non è admin nemmeno, neanche il Triumvirato');
select pg_temp.entra(1);

select throws_ok($$ select pg_temp.carica('[]') $$, 'La lista è vuota');
select throws_ok('select pg_temp.carica(pg_temp.lista() || pg_temp.lista())', null, 'una lista con ripetizioni non entra');
select throws_ok($$ select pg_temp.carica(pg_temp.lista(), 'giugno') $$, 'Per salvare il FVM servono il momento e la data');
select throws_ok($$ select pg_temp.carica(pg_temp.lista(), 'giugno', current_date + 1) $$, 'La data del FVM non può essere nel futuro');
select throws_ok($$ select pg_temp.carica(pg_temp.lista(), 'giugno', '2025-01-10') $$, 'La data non corrisponde al FVM di giugno');
select throws_ok($$ select pg_temp.carica(jsonb_set(pg_temp.lista(), '{2,ruoli}', '["DC"]')) $$, '23514', null, 'una riga sbagliata ferma tutto');
reset role;
select results_eq('select nome, serie_a from public.giocatori where id between 900001 and 900009 order by id',
  $$ values ('Rossi', 'Alfa'), ('Bianchi', 'Beta'), ('Verdi', 'Beta') $$, 'dopo un errore non resta nessuna modifica');
select is_empty('select * from public.caricamenti', 'nemmeno nell''elenco dei caricamenti');

set local role authenticated;
select lives_ok('select pg_temp.carica(pg_temp.lista())', 'l''admin carica la lista');
reset role;
select results_eq('select nome, ruoli, serie_a, nato_il from public.giocatori where id = 900001',
  $$ values ('Rossi A.', '{C,T}'::text[], 'Gamma', '2000-01-01'::date) $$, 'nome, ruoli e squadra si aggiornano, la data di nascita resta');
select is((select serie_a from public.giocatori where id = 900003), null, 'chi è uscito dalla lista resta, senza squadra');
select is((select nome from public.giocatori where id = 900009), 'Nuovo', 'i giocatori nuovi entrano');
select is_empty('select * from public.fvm where giocatore between 900001 and 900009', 'senza momento il FVM non si salva');
select is((select count(*)::int from interno.registro where tabella = 'giocatori' and motivo like 'Caricamento %' and (dopo->>'id')::int = 900002),
  0, 'chi non cambia non finisce nel registro');

set local role authenticated;
select lives_ok($$ select pg_temp.carica(pg_temp.lista(), 'giugno', '2025-06-10') $$, 'a giugno si salva anche il FVM');
select throws_ok($$ select pg_temp.carica(pg_temp.lista(), 'giugno', '2025-06-20') $$, 'Il FVM di giugno 2025 è già salvato, e non si cambia');
select results_eq('select count(*)::int from public.caricamenti', 'values (2)', 'l''admin vede i caricamenti');
select pg_temp.entra(2);
select is_empty('select * from public.caricamenti', 'gli altri no');
reset role;
select results_eq($$ select giocatore, valore from public.fvm where fotografia = '2025-06-10' order by 1 $$,
  'values (900001, 21), (900002, 5), (900009, 0)', 'il FVM di Lega è la metà, arrotondata per eccesso');

select * from finish();
rollback;
