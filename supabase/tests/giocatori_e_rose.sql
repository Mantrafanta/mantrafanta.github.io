begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- Squadre, persone e giocatori inventati. Id alti, per non incontrare quelli veri.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 2) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Tutto', pg_temp.sq('Uno'), true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'Sospeso', null, true, true, true);
insert into public.giocatori (id, nome, reparto, ruoli, serie_a) values
  (900001, 'Rossi', 'D', '{DC}', 'Alfa'), (900002, 'Bianchi', 'C', '{T,A}', null);

select throws_ok($$ insert into public.giocatori (id, nome, reparto, ruoli) values (900003, 'X', 'D', '{Dc}') $$,
  '23514', null, 'un ruolo sconosciuto viene rifiutato');
select throws_ok($$ insert into public.giocatori (id, nome, reparto, ruoli) values (900003, 'X', 'D', '{}') $$,
  '23514', null, 'almeno un ruolo serve');
select throws_ok($$ insert into public.giocatori (id, nome, reparto, ruoli) values (900003, 'X', 'D', '{POR}') $$,
  '23514', null, 'un portiere ha solo il reparto dei portieri');
select throws_ok($$ insert into public.giocatori (id, nome, reparto, ruoli) values (900001, 'Altro', 'D', '{DC}') $$,
  '23505', null, 'un id è di un solo giocatore');

-- Proprietà
insert into public.tesseramenti (giocatore, squadra, prezzo) values (900001, pg_temp.sq('Uno'), 30);
select throws_ok($$ insert into public.tesseramenti (giocatore, squadra, prezzo) values (900001, pg_temp.sq('Due'), 30) $$,
  '23P01', null, 'un giocatore non può essere di due squadre');
select throws_ok($$ insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (900001, pg_temp.sq('Due'), 30, '2027-01-10') $$,
  '23P01', null, 'nemmeno da una data futura');
select throws_ok($$ insert into public.tesseramenti (giocatore, squadra, prezzo) values (900001, pg_temp.sq('Uno'), 30) $$,
  '23P01', null, 'né due volte della stessa');
update public.tesseramenti set al = '2027-01-10' where giocatore = 900001;
select throws_ok($$ insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (900001, pg_temp.sq('Due'), 30, '2027-01-09') $$,
  '23P01', null, 'un passaggio non può iniziare prima della fine del precedente');
select lives_ok($$ insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (900001, pg_temp.sq('Due'), 30, '2027-01-10') $$,
  'nel giorno del passaggio cambia proprietario');
select throws_ok($$ insert into public.tesseramenti (giocatore, squadra, prezzo) values (900002, pg_temp.sq('Uno'), -1) $$,
  '23514', null, 'un prezzo negativo viene rifiutato');
select throws_ok($$ insert into public.tesseramenti (giocatore, squadra, prezzo) values (999999, pg_temp.sq('Uno'), 1) $$,
  '23503', null, 'e un giocatore inesistente anche');

-- Prestiti e contratti
create temp table t as select id from public.tesseramenti where giocatore = 900001 and al is null;
select throws_ok($$ insert into public.prestiti (tesseramento, squadra, al) select id, pg_temp.sq('Due'), '2027-06-30' from t $$,
  'Una squadra non può avere in prestito un proprio giocatore', 'non ci si presta un proprio giocatore');
select lives_ok($$ insert into public.prestiti (tesseramento, squadra, al) select id, pg_temp.sq('Uno'), '2027-06-30' from t $$,
  'il prestito va a un''altra squadra');
select throws_ok($$ insert into public.prestiti (tesseramento, squadra, dal, al) select id, pg_temp.sq('Uno'), '2027-06-30', '2027-12-31' from t $$,
  '23P01', null, 'uno alla volta, ultimo giorno compreso');
select lives_ok($$ insert into public.prestiti (tesseramento, squadra, dal, al) select id, pg_temp.sq('Uno'), '2027-07-01', '2027-12-31' from t $$,
  'dal giorno dopo se ne può fare un altro');
select throws_ok($$ insert into public.contratti (tesseramento, al) select id, '2028-06-29' from t $$,
  '23514', null, 'un contratto scade il 30 giugno');
select throws_ok($$ insert into public.contratti (tesseramento, al, anni) select id, '2028-06-30', 4 from t $$,
  '23514', null, 'e dura 2 o 3 anni');
select lives_ok($$ insert into public.contratti (tesseramento, al) select id, '2028-06-30' from t $$, 'un contratto si registra');
select throws_ok($$ insert into public.contratti (tesseramento, dal, al) select id, '2027-07-01', '2029-06-30' from t $$,
  '23P01', null, 'ma uno alla volta');

-- Fotografie
insert into public.fotografie (data, momento) values ('2099-08-20', 'agosto');
insert into public.fvm (fotografia, giocatore, valore) values ('2099-08-20', 900001, 37);
select throws_ok($$ update public.fvm set valore = 38 where giocatore = 900001 $$,
  'Il FVM salvato è una fotografia: non si modifica', 'un FVM salvato non cambia');
select throws_ok($$ update public.fotografie set data = '2099-08-21' where data = '2099-08-20' $$,
  'Il FVM salvato è una fotografia: non si modifica', 'e la sua data nemmeno');
select throws_ok($$ insert into public.fotografie (data, momento) values ('2099-08-25', 'agosto') $$,
  '23505', null, 'una sola fotografia di agosto all''anno');
select throws_ok($$ update public.stagioni set asta_il = '2027-08-28' where anno = 2026 $$,
  '23514', null, 'l''asta è nell''anno in cui inizia la stagione');

-- Permessi: si legge, non si scrive, nemmeno con tutti i ruoli.
set local role anon;
select throws_ok('select * from public.tesseramenti', '42501', null, 'senza accesso le rose non si leggono');
select throws_ok('select * from public.giocatori', '42501', null, 'e i giocatori nemmeno');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select is((select count(*)::int from public.giocatori) + (select count(*)::int from public.fotografie)
  + (select count(*)::int from public.fvm) + (select count(*)::int from public.tesseramenti)
  + (select count(*)::int from public.prestiti) + (select count(*)::int from public.contratti), 0, 'chi è sospeso non vede niente');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select is((select count(*)::int from public.tesseramenti where giocatore = 900001), 2, 'chi è attivo vede i passaggi di tutti');
select is((select valore from public.fvm where giocatore = 900001), 37, 'e il FVM');
select throws_ok('update public.tesseramenti set prezzo = 1', '42501', null, 'nessuno cambia un prezzo a mano');
select throws_ok('delete from public.contratti', '42501', null, 'o toglie un contratto');

select * from finish();
rollback;
