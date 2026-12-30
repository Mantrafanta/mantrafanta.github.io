begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'), ('00000000-0000-0000-0000-000000000002', 'altro@example.com');
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false);
insert into public.giocatori (id, nome, reparto, ruoli) values
  (900001, 'Rossi', 'C', '{C}'), (900002, 'Bianchi', 'D', '{DC}'), (900003, 'Verdi', 'A', '{PC}');
insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values
  (900001, pg_temp.sq('Uno'), 10, null), (900003, pg_temp.sq('Uno'), 30, current_date - 10);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
-- Le date sono giorni da oggi.
create function pg_temp.presta(p_giocatore int, p_squadra text, p_dal int, p_al int) returns int language sql as $$
  select public.rose_importa('rose.xlsx', repeat('d', 64), null, '[]', '[]', jsonb_build_array(jsonb_build_object(
    'giocatore', p_giocatore, 'squadra', pg_temp.sq(p_squadra), 'dal', current_date + p_dal, 'al', current_date + p_al))) $$;
create function pg_temp.dove(p_giocatore int) returns text language sql as $$
  select s.nome from public.rose r join sq s on s.id = r.squadra where giocatore = p_giocatore $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok($$ select pg_temp.presta(900001, 'Due', 0, 30) $$, '42501', null, 'senza accesso non si registra');
set local role authenticated;
select pg_temp.entra(2);
select throws_ok($$ select pg_temp.presta(900001, 'Due', 0, 30) $$, '42501', null, 'chi non è admin nemmeno');
select pg_temp.entra(1);
select throws_ok($$ select pg_temp.presta(900001, 'Due', 0, null) $$, 'Mancano le date del prestito di Rossi');
select throws_ok($$ select pg_temp.presta(900001, 'Due', 2, 30) $$, 'Il prestito di Rossi non può iniziare nel futuro');
select throws_ok($$ select pg_temp.presta(900001, 'Due', -30, -2) $$, 'Il prestito di Rossi è già finito: controlla la data');
select throws_ok($$ select pg_temp.presta(900002, 'Due', 0, 30) $$, 'Il prestito di Bianchi non si può registrare: non è di nessuna squadra');
select throws_ok($$ select pg_temp.presta(900003, 'Due', -20, 30) $$, 'Il prestito di Verdi non può iniziare prima del suo acquisto');
select throws_ok($$ select pg_temp.presta(900001, 'Uno', 0, 30) $$, 'Una squadra non può avere in prestito un proprio giocatore');
select lives_ok($$ select pg_temp.presta(900001, 'Due', -5, 30) $$, 'un prestito si registra anche da solo');
select is(pg_temp.dove(900001), 'Squadra Due', 'e il giocatore risulta nella squadra che lo ha ricevuto');
select throws_ok($$ select pg_temp.presta(900001, 'Due', 0, 60) $$, 'Rossi in quelle date è già in prestito');
select lives_ok('select public.caricamento_annulla((select max(id) from public.caricamenti))', 'se era sbagliato si annulla il caricamento');
select is(pg_temp.dove(900001), 'Squadra Uno', 'e il giocatore torna alla sua squadra');

-- Dal file: un acquisto che è già in prestito altrove.
create temp table id (id int);
grant all on id to authenticated;
create function pg_temp.carica(p_al int) returns int language sql as $$
  select public.rose_importa('rose.xlsx', repeat('d', 64), current_date - 1,
    jsonb_build_array(jsonb_build_object('giocatore', 900002, 'squadra', pg_temp.sq('Uno'), 'prezzo', 5)), '[]',
    jsonb_build_array(jsonb_build_object('giocatore', 900002, 'squadra', pg_temp.sq('Due'), 'dal', current_date, 'al', current_date + p_al))) $$;
select throws_ok('select pg_temp.carica(-1)', null, null, 'se il prestito non va bene non si salva niente');
select is_empty('select * from public.tesseramenti where giocatore = 900002', 'nemmeno l''acquisto');
insert into id select pg_temp.carica(30);
select results_eq('select proprietaria, squadra from public.rose where giocatore = 900002',
  $$ select pg_temp.sq('Uno'), pg_temp.sq('Due') $$, 'acquisto e prestito si salvano insieme');
select lives_ok('select public.caricamento_annulla((select id from id))', 'e si annullano insieme');
select is_empty('select * from public.rose where giocatore = 900002', 'senza lasciare niente');

-- La data dell'ultimo file, anche quando non cambia niente
select is(public.rose_aggiornate_il(), null, 'un file annullato non conta');
select lives_ok($$ select public.rose_importa('rose.xlsx', repeat('e', 64), null, '[]', '[]', '[]') $$, 'un file uguale alle rose si conferma');
select pg_temp.entra(2);
select is(public.rose_aggiornate_il(), (now() at time zone 'Europe/Rome')::date, 'la data la vede anche chi non è admin');
select pg_temp.entra(3);
select is(public.rose_aggiornate_il(), null, 'chi non ha un accesso attivo no');
set local role anon;
select throws_ok('select public.rose_aggiornate_il()', '42501', null, 'e nemmeno chi non è entrato');
reset role;

select * from finish();
rollback;
