begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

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
-- Una stagione lontana, così l'asta è sempre nel futuro.
insert into public.stagioni (anno, asta_il) values (2089, '2089-08-28'), (2090, '2090-08-28');
insert into public.parametri (stagione, chiave, valore)
  select s, chiave, valore from public.parametri, (values (2089), (2090)) x (s) where stagione = 2027;

-- Di Uno: 1-5 sotto contratto, 6 contratto scaduto, 7-12 senza contratto, 13 U21, 14 acquisto estivo, 15 ceduto a Due il
-- giorno dell'asta, 16 in prestito a Due, 17 sotto contratto e in prestito. 18 è di Due, in prestito a Uno.
insert into public.giocatori (id, nome, reparto, ruoli, nato_il)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}', case n when 12 then null when 13 then '2068-08-29' else '2060-01-01' end::date
  from generate_series(1, 18) n;
insert into public.tesseramenti (giocatore, squadra, prezzo, dal, al)
  select 900000 + n, pg_temp.sq(case n when 18 then 'Due' else 'Uno' end), case n when 7 then 55 else 5 end,
    case n when 14 then '2090-07-10' end::date, case n when 15 then '2090-08-28' end::date from generate_series(1, 18) n;
insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (900015, pg_temp.sq('Due'), 5, '2090-08-28');
create function pg_temp.t(n int) returns int language sql security definer as $$
  select min(id) from public.tesseramenti where giocatore = 900000 + n $$;
insert into public.contratti (tesseramento, al) select pg_temp.t(n), case when n < 3 then '2093-06-30' else '2091-06-30' end::date
  from generate_series(1, 5) n;
insert into public.contratti (tesseramento, al) values (pg_temp.t(6), '2090-06-30');
insert into public.prestiti (tesseramento, squadra, dal, al) values
  (pg_temp.t(16), pg_temp.sq('Due'), '2090-02-01', '2091-06-30'), (pg_temp.t(18), pg_temp.sq('Uno'), '2090-02-01', '2091-06-30');
insert into public.fotografie values ('2090-06-15', 'giugno'), ('2090-08-20', 'agosto');
insert into public.fvm values ('2090-06-15', 900013, 9), ('2090-08-20', 900013, 12);
create function pg_temp.d() returns int language sql security definer as $$ select max(id) from public.dichiarazioni $$;
create function pg_temp.salva(p_obiettivo int, variadic p text[]) returns void language sql as $$
  select public.dichiarazione_salva(pg_temp.d(), p_obiettivo, (select coalesce(jsonb_agg(jsonb_build_object(
    'giocatore', 900000 + split_part(x, ' ', 2)::int, 'come', split_part(x, ' ', 1))), '[]') from unnest(p) x where x <> '')) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok('select public.dichiarazione_crea()', '42501', null, 'senza accesso no');
select throws_ok('select * from public.dichiarazioni', '42501', null, 'e non si legge');
set local role authenticated;
select pg_temp.entra(4);
select throws_ok('select * from public.dichiarazione_candidati(1, 2090)', '42501', null, 'chi è sospeso non legge i candidati');
select pg_temp.entra(1);
select throws_ok('select public.dichiarazione_crea()', 'Le dichiarazioni non sono ancora aperte');
reset role;
update public.stagioni set dichiarazioni_al = '2090-08-28 10:00+00' where anno = 2090;
set local role authenticated;

-- ---------------------------------------------------------------- Candidati
create temp view chi as select giocatore - 900000 as n, * from public.dichiarazione_candidati(pg_temp.sq('Uno'), 2090);
select results_eq('select n from chi order by 1', 'select unnest(array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,17,18])',
  'chi parte con l''asta o è prestato ad altri non c''è, chi arriva in prestito sì');
select results_eq('select contratto_anni, count(*)::int from chi group by 1 order by 1',
  'values (2, 3), (3, 2), (null, 11)', 'la durata è quella della stagione che comincia');
select is((select conferma from chi where n = 7), 110, 'riferimento 55 costa 110');
select results_eq('select n, conferma_no from chi where conferma_no is not null and contratto_anni is null order by 1',
  $$ values (6, 'Il suo contratto è scaduto'), (14, 'È un acquisto estivo'), (18, 'È in prestito') $$, 'chi non si può confermare, e perché');
select results_eq('select n, prezzo from chi where n in (17, 18) order by 1', 'values (17, 5), (18, 0)', 'chi arriva in prestito vale zero, chi è prestato con un contratto no');
select results_eq('select n from chi where estivo order by 1', 'values (14), (18)', 'gli acquisti estivi');
select results_eq('select n, u21, fvm_giugno, fvm_agosto from chi where u21 is not false order by 1',
  $$ values (12, null::boolean, null::int, null::int), (13, true, 9, 12) $$, 'gli U21, con i FVM di giugno e di agosto');

-- ------------------------------------------------------------------- Bozza
select lives_ok('select public.dichiarazione_crea()', 'si comincia');
select throws_ok('select public.dichiarazione_crea()', 'La dichiarazione di questa stagione c''è già: ricarica la pagina');
select throws_ok($$ select pg_temp.salva(null, 'conferma 15') $$, 'Giocatore 15 non sarà nella tua rosa il giorno dell''asta: toglilo');
select throws_ok($$ select pg_temp.salva(null, 'contratto 7') $$, 'I contratti in corso non si scelgono: contano da soli');
select lives_ok($$ select pg_temp.salva(1, 'conferma 7', 'conferma 8', 'conferma 9', 'conferma 10') $$, 'una bozza può essere fuori limite');
select pg_temp.entra(2);
select is_empty('select * from public.dichiarazioni', 'la bozza di un altro non si vede');
select is_empty('select * from public.dichiarazioni_giocatori', 'nemmeno i suoi giocatori');
select throws_ok('select public.dichiarazione_invia(pg_temp.d())', '42501', 'Puoi agire solo per la tua squadra', 'e non si invia');
select pg_temp.entra(3);
select is_empty('select * from public.dichiarazioni', 'non la vede nemmeno il Triumvirato');

-- ------------------------------------------------------------------- Invio
select pg_temp.entra(1);
select throws_ok('select public.dichiarazione_invia(pg_temp.d())', 'Fuori limite: 4 conferme, il massimo è 3');
select pg_temp.salva(null, 'conferma 6');
select throws_ok('select public.dichiarazione_invia(pg_temp.d())', 'Giocatore 6 non si può confermare. Il suo contratto è scaduto');
select pg_temp.salva(null, 'estivo 7');
select throws_ok('select public.dichiarazione_invia(pg_temp.d())', 'Giocatore 7 non è un acquisto estivo');
select pg_temp.salva(null, 'u21 7');
select throws_ok('select public.dichiarazione_invia(pg_temp.d())', 'Giocatore 7 non può stare tra gli U21');
select pg_temp.salva(null, 'conferma 7', 'conferma 8', 'conferma 9', 'estivo 14', 'estivo 18', 'u21 12', 'u21 13');
select throws_ok('select public.dichiarazione_invia(pg_temp.d())', 'Fuori limite: 12 giocatori, il massimo è 11', 'i contratti contano da soli');
select pg_temp.salva(2, 'conferma 7', 'conferma 8', 'estivo 14', 'estivo 18', 'u21 12', 'u21 13');
select lives_ok('select public.dichiarazione_invia(pg_temp.d())', 'dentro i limiti si invia');
select results_eq('select come, count(*)::int, sum(importo)::int from public.dichiarazioni_giocatori group by 1 order by 1',
  $$ values ('conferma', 2, 120), ('contratto', 5, null), ('estivo', 2, null), ('u21', 2, null) $$, 'con i contratti e il costo delle conferme');
select throws_ok($$ select pg_temp.salva(null, '') $$, 'Questa dichiarazione è già stata inviata: ritirala per modificarla');
select pg_temp.entra(2);
select is_empty('select * from public.dichiarazioni', 'prima dell''approvazione gli altri non la vedono');
select is_empty('select * from public.dichiarazioni_giocatori', 'e non ne vedono i giocatori');
select pg_temp.entra(3);
select is((select count(*)::int from public.dichiarazioni_giocatori), 11, 'il Triumvirato sì');

-- ------------------------------------------------------------------ Ritiro
select throws_ok('select public.dichiarazione_ritira(pg_temp.d())', '42501', null, 'ma non la ritira');
select pg_temp.entra(1);
select lives_ok('select public.dichiarazione_ritira(pg_temp.d())', 'chi l''ha inviata la può ritirare');
select results_eq('select d.stato, count(*)::int, sum(importo)::int from public.dichiarazioni d join public.dichiarazioni_giocatori g on g.dichiarazione = d.id group by 1',
  $$ values ('bozza', 6, null::int) $$, 'e torna la bozza di prima');
reset role;
update public.stagioni set dichiarazioni_al = now() - interval '1 minute' where anno = 2090;
set local role authenticated;
select throws_ok('select public.dichiarazione_invia(pg_temp.d())', 'Il termine per le dichiarazioni è passato: chiedi al Triumvirato di riaprirlo');

-- ------------------------------------------------------- Una volta sola
reset role;
insert into public.dichiarazioni (tipo, squadra, stagione, stato, autore, inviata_il, decisa_il)
  values ('estiva', pg_temp.sq('Uno'), 2089, 'approvata', '00000000-0000-0000-0000-000000000001', now(), now());
insert into public.dichiarazioni_giocatori (dichiarazione, giocatore, tesseramento, come) values (pg_temp.d(), 900008, pg_temp.t(8), 'conferma');
set local role authenticated;
select is((select conferma_no from chi where n = 8), 'Già confermato nel 2089', 'la conferma vale una volta sola');
select pg_temp.entra(2);
select is((select count(*)::int from public.dichiarazioni), 1, 'una dichiarazione approvata la vedono tutti');

select * from finish();
rollback;
