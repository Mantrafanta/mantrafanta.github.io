begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

-- Squadre, giocatori e numeri inventati.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table dati (nome text primary key, d jsonb);
insert into dati values ('primo', $${
  "stagione": 2026, "data": "2026-12-01", "asta_il": "2026-08-20",
  "giocatori": [
    {"id": 900001, "nome": "Rossi", "reparto": "P", "ruoli": ["POR"], "serie_a": "Alfa", "nato_il": "2005-01-01", "fvm": 10, "squadra": "Squadra Uno", "prezzo": 5},
    {"id": 900002, "nome": "Bianchi", "reparto": "D", "ruoli": ["DD", "E"], "fvm": 20, "squadra": "squadra uno", "prezzo": 30, "contratto_al": "2028-06-30"},
    {"id": 900003, "nome": "Verdi", "reparto": "A", "ruoli": ["PC"], "serie_a": "Beta", "squadra": "Squadra Due", "prezzo": 50, "prestito_a": "Squadra Uno", "prestito_al": "2027-06-30"},
    {"id": 900004, "nome": "Neri", "reparto": "C", "ruoli": ["M"], "serie_a": "Beta", "squadra": "Squadra Due", "prezzo": 7}],
  "movimenti": [
    {"squadra": "Squadra Uno", "data": "2026-08-20", "causale": "trattativa", "operazione": "X-1", "descrizione": "Verdi", "importo": 12},
    {"squadra": "Squadra Due", "data": "2026-08-20", "causale": "trattativa", "operazione": "X-1", "descrizione": "Verdi", "importo": -12}],
  "totali": [
    {"squadra": "Squadra Uno", "in_rosa": 3, "portieri": 1, "di_proprieta": 2, "valore": 35, "contratti": 1, "saldo": 12},
    {"squadra": "Squadra Due", "in_rosa": 1, "portieri": 0, "di_proprieta": 2, "valore": 57, "contratti": 0, "saldo": -12}]
}$$);
create function pg_temp.carica(p text) returns void language sql as $$ select interno.carica_dati_iniziali(d) from dati where nome = p $$;
create function pg_temp.righe() returns bigint language sql as $$ select count(*) from interno.registro $$;

-- Errori: non resta niente.
insert into dati select 'totale', jsonb_set(d, '{totali,0,valore}', '36') from dati where nome = 'primo';
select throws_like($$ select pg_temp.carica('totale') $$, 'I totali di Squadra Uno non coincidono%', 'un totale diverso ferma tutto');
select is_empty('select from public.tesseramenti', 'e non lascia dati a metà');
insert into dati select 'ignota', jsonb_set(d, '{giocatori,0,squadra}', '"Squadra Tre"') from dati where nome = 'primo';
select throws_ok($$ select pg_temp.carica('ignota') $$, 'Squadra non riconosciuta: Squadra Tre', 'una squadra sconosciuta viene detta per nome');
insert into dati select 'doppio', jsonb_set(d, '{giocatori,4}', d->'giocatori'->0) from dati where nome = 'primo';
select throws_ok($$ select pg_temp.carica('doppio') $$, 'Nei dati Rossi compare due volte', 'un giocatore ripetuto viene rifiutato');
insert into dati select 'senza', d - 'totali' from dati where nome = 'primo';
select throws_ok($$ select pg_temp.carica('senza') $$, 'Mancano stagione, data, asta_il o totali', 'senza totali non si carica');

-- Primo caricamento
select lives_ok($$ select pg_temp.carica('primo') $$, 'i dati giusti entrano');
select is((select count(*)::int from public.tesseramenti where dal is null and al is null), 4, 'chi era già in rosa non ha una data di arrivo');
select is((select asta_il from public.stagioni where anno = 2026), '2026-08-20'::date, 'la stagione ha la data dell''asta');
select is((select count(*)::int from public.fvm), 2, 'il FVM mancante resta vuoto');

create temp table prima as select pg_temp.righe() n;
select lives_ok($$ select pg_temp.carica('primo') $$, 'ripetere con gli stessi dati riesce');
select is(pg_temp.righe(), (select n from prima), 'e non cambia niente');

-- Dati aggiornati: Bianchi passa di squadra e perde il contratto, Neri esce, Gialli arriva,
-- il prestito di Verdi finisce, il prezzo di Rossi e l'importo di X-1 erano sbagliati.
insert into dati values ('dopo', $${
  "stagione": 2026, "data": "2027-02-10", "asta_il": "2026-08-20",
  "giocatori": [
    {"id": 900001, "nome": "Rossi M.", "reparto": "P", "ruoli": ["POR"], "serie_a": "Gamma", "fvm": 10, "squadra": "Squadra Uno", "prezzo": 6},
    {"id": 900002, "nome": "Bianchi", "reparto": "D", "ruoli": ["DD", "E"], "fvm": 20, "squadra": "Squadra Due", "prezzo": 30},
    {"id": 900003, "nome": "Verdi", "reparto": "A", "ruoli": ["PC"], "serie_a": "Beta", "squadra": "Squadra Due", "prezzo": 50},
    {"id": 900005, "nome": "Gialli", "reparto": "C", "ruoli": ["C"], "serie_a": "Beta", "squadra": "Squadra Uno", "prezzo": 9}],
  "movimenti": [
    {"squadra": "Squadra Uno", "data": "2026-08-20", "causale": "trattativa", "operazione": "X-1", "descrizione": "Verdi", "importo": 15},
    {"squadra": "Squadra Due", "data": "2026-08-20", "causale": "trattativa", "operazione": "X-1", "descrizione": "Verdi", "importo": -15}],
  "totali": [
    {"squadra": "Squadra Uno", "in_rosa": 2, "portieri": 1, "di_proprieta": 2, "valore": 15, "contratti": 0, "saldo": 15},
    {"squadra": "Squadra Due", "in_rosa": 2, "portieri": 0, "di_proprieta": 2, "valore": 80, "contratti": 0, "saldo": -15}]
}$$);
select lives_ok($$ select pg_temp.carica('dopo') $$, 'i dati aggiornati entrano');
select results_eq($$ select s.nome, t.dal, t.al from public.tesseramenti t join public.squadre s on s.id = t.squadra
  where giocatore = 900002 order by t.id $$,
  $$ values ('Squadra Uno', null::date, '2027-02-10'::date), ('Squadra Due', '2027-02-10', null) $$, 'il passaggio di squadra resta scritto');
select is((select al from public.tesseramenti where giocatore = 900004), '2027-02-10'::date, 'chi esce ha la data di uscita');
select is((select dal from public.tesseramenti where giocatore = 900005), '2027-02-10'::date, 'chi arriva ha la data di arrivo');
select is((select al from public.prestiti), '2027-02-09'::date, 'il prestito finito si chiude');
select results_eq($$ select nome, serie_a, nato_il from public.giocatori where id = 900001 $$,
  $$ values ('Rossi M.', 'Gamma', '2005-01-01'::date) $$, 'il giocatore si aggiorna, senza perdere la data di nascita');
select is((select prezzo from public.tesseramenti where giocatore = 900001), 6, 'il prezzo si corregge');
select results_eq($$ select importo, descrizione from public.movimenti m join public.squadre s on s.id = m.squadra
  where s.nome = 'Squadra Uno' order by m.id $$,
  $$ values (12, 'Verdi'), (3, 'Aggiornamento: Verdi') $$, 'dei crediti si aggiunge solo la differenza');
update prima set n = pg_temp.righe();
select pg_temp.carica('dopo');
select is(pg_temp.righe(), (select n from prima), 'anche questi si possono ripetere');

-- Casi da decidere a mano
insert into dati select 'fvm', jsonb_set(d, '{giocatori,0,fvm}', '11') from dati where nome = 'dopo';
select throws_ok($$ select pg_temp.carica('fvm') $$, 'Il FVM di Rossi M. è diverso da quello già salvato', 'un FVM salvato non si sovrascrive');
insert into public.contratti (tesseramento, al) select id, '2028-06-30' from public.tesseramenti where giocatore = 900003 and al is null;
select throws_ok($$ select pg_temp.carica('dopo') $$, 'Nei dati manca il contratto di Verdi, che nell''app c''è', 'un contratto non sparisce in silenzio');

-- Permessi e protezione delle operazioni degli utenti
select ok(not has_function_privilege('authenticated', 'interno.carica_dati_iniziali(jsonb)', 'execute'), 'dall''app non si avvia');
select ok(not has_function_privilege('anon', 'interno.carica_dati_iniziali(jsonb)', 'execute'), 'né da fuori');
select ok(not has_function_privilege('service_role', 'interno.carica_dati_iniziali(jsonb)', 'execute'), 'né con la chiave segreta');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000001', 'uno@example.com');
insert into public.utenti (id, nome) values ('00000000-0000-0000-0000-000000000001', 'Marta');
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, autore)
  select 2026, id, '2027-03-01', 'gol', 'Gol', 1, '00000000-0000-0000-0000-000000000001' from public.squadre where nome = 'Squadra Uno';
select throws_like($$ select pg_temp.carica('dopo') $$, 'Nell''app ci sono già operazioni degli utenti%', 'dopo la prima operazione di un utente non si ricarica più');

select * from finish();
rollback;
