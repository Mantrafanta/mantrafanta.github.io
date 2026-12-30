begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 4) n;
insert into public.utenti (id, nome, squadra, triumvirato, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', pg_temp.sq('Uno'), false, false),
  ('00000000-0000-0000-0000-000000000002', 'Dario', pg_temp.sq('Due'), false, false),
  ('00000000-0000-0000-0000-000000000003', 'Elio', pg_temp.sq('Tre'), true, false),
  ('00000000-0000-0000-0000-000000000004', 'Sospeso', null, false, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.oggi() returns date language sql as $$ select (now() at time zone 'Europe/Rome')::date $$;

-- Di Uno: 1 costa 13, 2 è sotto contratto con FVM 21, 3 sotto contratto senza FVM, 4 in prestito, 5 già ceduto, 6 U21.
-- 7 è di Due. 8 e 9 sono liberi (stesso ruolo e ruolo diverso), 10 è libero ma fuori listone.
insert into public.giocatori (id, nome, reparto, ruoli, serie_a, nato_il)
  select 900000 + n, 'Giocatore ' || n, 'D', case n when 9 then '{PC}' when 1 then '{DD,E}' when 8 then '{E}' else '{DC}' end::text[],
    case n when 10 then null else 'Alfa' end, case n when 6 then '2069-01-01' else '1995-01-01' end::date
  from generate_series(1, 10) n;
insert into public.tesseramenti (giocatore, squadra, prezzo, al)
  select 900000 + n, pg_temp.sq(case n when 7 then 'Due' else 'Uno' end), case n when 1 then 13 else 40 end,
    case n when 5 then pg_temp.oggi() + 10 end from generate_series(1, 7) n;
create function pg_temp.t(n int) returns int language sql security definer as $$
  select min(id) from public.tesseramenti where giocatore = 900000 + n $$;
insert into public.contratti (tesseramento, al) values (pg_temp.t(2), '2090-06-30'), (pg_temp.t(3), '2090-06-30');
insert into public.prestiti (tesseramento, squadra, al) values (pg_temp.t(4), pg_temp.sq('Due'), '2090-06-30');
insert into public.fotografie values ('2001-08-20', 'agosto'), ('2002-06-20', 'giugno');
insert into public.fvm values ('2001-08-20', 900002, 90), ('2002-06-20', 900002, 21), ('2002-06-20', 900001, 99), ('2002-06-20', 900006, 7);
create function pg_temp.d() returns int language sql security definer as $$ select max(id) from public.dichiarazioni $$;
create function pg_temp.caso(n int, p_caso text) returns text language sql as $$
  select concat_ws(' ', base, valore, percento, recupero, vietato) from public.svincolo_casi(900000 + n) where caso = p_caso $$;
create function pg_temp.richiedi(n int, p_caso text, p_sostituto int default null, p_prezzo int default null) returns int
language sql as $$ select public.svincolo_richiedi(900000 + n, p_caso, 900000 + p_sostituto, p_prezzo) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok('select public.svincolo_richiedi(900001, ''estero'')', '42501', null, 'senza accesso no');
set local role authenticated;
select pg_temp.entra(4);
select throws_ok('select * from public.svincolo_casi(900001)', '42501', null, 'chi è sospeso non legge');
select throws_ok('select pg_temp.richiedi(1, ''estero'')', '42501', null, 'e non svincola');
select pg_temp.entra(1);

-- --------------------------------------------------------------- Mercato chiuso
select is(pg_temp.caso(1, 'volontario'), 'prezzo 13 50 7 Il mercato è chiuso', 'a mercato chiuso niente svincolo volontario');
select throws_ok('select pg_temp.richiedi(1, ''volontario'')', 'Non si può svincolare così. Il mercato è chiuso');
reset role;
insert into public.sessioni (nome, dal, al) values ('Prova', pg_temp.oggi() - 1, pg_temp.oggi());
set local role authenticated;

-- ------------------------------------------------------ I casi del punto 5.4
select is(pg_temp.caso(1, 'volontario'), 'prezzo 13 50 7', 'senza contratto metà del prezzo, per eccesso');
select is(pg_temp.caso(2, 'volontario'), 'fvm 21 50 11', 'sotto contratto metà dell''ultimo FVM, per eccesso');
select is(pg_temp.caso(1, 'estero'), 'prezzo 13 100 13', 'all''estero tutto il prezzo');
select is(pg_temp.caso(2, 'estero'), 'fvm 21 100 21', 'o tutto il FVM se è sotto contratto');
select is(pg_temp.caso(1, 'lascia'), 'prezzo 13 50 7', 'via dalla Serie A ma in Italia, metà');
select is(pg_temp.caso(3, 'volontario'), 'fvm 50 Manca il FVM di Lega', 'senza FVM non si calcola');
select is(pg_temp.caso(4, 'estero'), 'prezzo 40 100 40 È in prestito fino al 30/06/2090: prima va interrotto', 'chi è in prestito non si svincola');
select is(pg_temp.caso(5, 'estero'), 'prezzo 40 100 40 È già ceduto dal ' || to_char(pg_temp.oggi() + 10, 'DD/MM/YYYY'), 'nemmeno chi è già ceduto');
select is(pg_temp.caso(6, 'esubero'), null, 'l''esubero lo vede solo il Triumvirato');
select is_empty('select * from public.svincolo_casi(900008)', 'un giocatore libero non si svincola');
reset role;
-- Un U21 si svincola senza penale da giugno fino all'asta.
insert into public.stagioni (anno, asta_il) values (2090, '2090-08-28');
create function pg_temp.u21(n int, p_giorno date) returns text language sql as $$
  select concat_ws(' ', base, valore, percento, recupero, vietato) from interno.casi_svincolo(900000 + n, p_giorno) where caso = 'u21' $$;
select is(pg_temp.u21(6, '2090-07-20'), 'fvm 7 100 7', 'U21 non portato negli 8+3: nessuna penale');
select is(pg_temp.u21(6, '2090-08-28'), 'fvm 7 100 7', 'anche il giorno dell''asta');
select is(pg_temp.u21(6, '2090-08-29'), 'fvm 7 100 7 Vale da giugno fino all''asta', 'ma non dopo');
select is(pg_temp.u21(6, '2090-05-31'), 'fvm 7 100 7 Vale da giugno fino all''asta', 'né prima di giugno');
select is(pg_temp.u21(1, '2090-07-20'), 'fvm 99 100 99 Non è un U21', 'e solo se è un U21');
set local role authenticated;

-- ----------------------------------------------------------------- Richiesta
select throws_ok('select pg_temp.richiedi(7, ''estero'')', '42501', 'Puoi agire solo per la tua squadra');
select throws_ok('select pg_temp.richiedi(1, ''esubero'')', 'Un esubero lo registra il Triumvirato');
select throws_ok('select pg_temp.richiedi(1, ''volontario'', 8, 5)', 'Il sostituto vale solo per chi lascia la Serie A');
select throws_ok('select pg_temp.richiedi(1, ''estero'', 8, 5)', 'A mercato aperto il sostituto si prende come ogni altro acquisto');
select lives_ok('select pg_temp.richiedi(2, ''volontario'')', 'si chiede lo svincolo');
select throws_ok('select pg_temp.richiedi(2, ''volontario'')', 'C''è già una richiesta di svincolo per questo giocatore');
select lives_ok('select public.dichiarazione_ritira(pg_temp.d())', 'e si ritira');
select is((select stato from public.dichiarazioni where id = pg_temp.d()), 'annullata', 'senza tornare una bozza');
select pg_temp.richiedi(2, 'volontario');
select pg_temp.entra(2);
select is_empty('select * from public.dichiarazioni', 'gli altri non la vedono finché non è approvata');
-- Il mercato chiude prima dell'approvazione: conta il giorno della richiesta.
reset role;
update public.dichiarazioni set inviata_il = now() - interval '1 day' where id = pg_temp.d();
update public.sessioni set al = pg_temp.oggi() - 1;
set local role authenticated;
select pg_temp.entra(3);
select lives_ok('select public.dichiarazione_approva(pg_temp.d())', 'si approva anche a mercato chiuso, se era stata inviata in tempo');
select is((select al from public.tesseramenti where id = pg_temp.t(2)), pg_temp.oggi(), 'il giocatore esce oggi');
select is_empty('select * from public.rose where giocatore = 900002', 'e non è più in una rosa');
select results_eq($$ select squadra, causale, importo, data from public.movimenti where operazione = 'Svincolo ' || pg_temp.d() $$,
  $$ values (pg_temp.sq('Uno'), 'svincolo', 11, pg_temp.oggi()) $$, 'il recupero entra');

-- ----------------------------------------------------------------- Sostituto
select pg_temp.entra(1);
select throws_ok('select pg_temp.richiedi(1, ''estero'', 9, 5)', 'Giocatore 9 non ha un ruolo in comune con Giocatore 1');
select throws_ok('select pg_temp.richiedi(1, ''estero'', 7, 5)', 'Giocatore 7 non è libero: è già di una squadra');
select throws_ok('select pg_temp.richiedi(1, ''estero'', 10, 5)', 'Giocatore 10 non è nell''ultimo listone');
select throws_ok('select pg_temp.richiedi(1, ''estero'', 8, 0)', 'Scrivi quanto è costato il sostituto');
select lives_ok('select pg_temp.richiedi(1, ''estero'', 8, 5)', 'con un ruolo in comune sì, a mercato chiuso');
select pg_temp.entra(3);
select lives_ok('select public.dichiarazione_approva(pg_temp.d())', 'si approva');
select results_eq('select giocatore, squadra, prezzo from public.rose where giocatore in (900001, 900008)',
  $$ values (900008, pg_temp.sq('Uno'), 5) $$, 'uno esce, l''altro entra con il suo prezzo');
select is((select sum(importo)::int from public.movimenti where operazione in ('Svincolo ' || pg_temp.d(), 'Acquisto ' || pg_temp.t(8))), 8,
  'recupero intero meno il costo del sostituto');

-- ------------------------------------------------- Il Triumvirato per un altro
select lives_ok('select pg_temp.richiedi(6, ''esubero'')', 'il Triumvirato registra un esubero per un''altra squadra');
reset role;
update public.tesseramenti set prezzo = 60 where id = pg_temp.t(6);
set local role authenticated;
select throws_ok('select public.dichiarazione_approva(pg_temp.d())',
  'Prezzo o FVM di Giocatore 6 sono cambiati: respingi la richiesta, così la squadra la rimanda aggiornata');

select * from finish();
rollback;
