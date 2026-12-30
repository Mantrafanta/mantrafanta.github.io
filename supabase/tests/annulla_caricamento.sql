begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'), ('00000000-0000-0000-0000-000000000002', 'altro@example.com');
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false);
insert into public.giocatori (id, nome, reparto, ruoli, serie_a, nato_il) values
  (900001, 'Rossi', 'C', '{C}', 'Alfa', '2000-01-01'), (900002, 'Bianchi', 'D', '{DC}', 'Beta', null),
  (900003, 'Verdi', 'A', '{PC}', 'Beta', null);
insert into public.tesseramenti (giocatore, squadra, prezzo) values (900001, pg_temp.sq('Uno'), 10);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;

-- In una prova tutto accade nella stessa transazione, quindi nello stesso istante. Il motivo distingue comunque
-- un caricamento dall'altro.
create temp table foto (quando text, giocatori jsonb, tesseramenti jsonb, fvm jsonb);
create function pg_temp.scatta(p text) returns void language sql as $$
  insert into foto select p,
    (select jsonb_agg(to_jsonb(g) order by id) from public.giocatori g where id between 900001 and 900009),
    (select jsonb_agg(to_jsonb(t) order by id) from public.tesseramenti t where squadra in (select id from sq)),
    (select jsonb_agg(to_jsonb(f)) from public.fotografie f where data = '2025-06-10') $$;
create function pg_temp.lista(p_squadra text) returns int language sql as $$
  select public.lista_importa('lista.xlsx', repeat('a', 64), jsonb_build_array(
    jsonb_build_object('id', 900001, 'nome', 'Rossi A.', 'reparto', 'C', 'ruoli', '["C","T"]'::jsonb, 'serie_a', p_squadra, 'fvm', 41),
    jsonb_build_object('id', 900002, 'nome', 'Bianchi', 'reparto', 'D', 'ruoli', '["DC"]'::jsonb, 'serie_a', 'Beta', 'fvm', 10),
    jsonb_build_object('id', 900009, 'nome', 'Nuovo', 'reparto', 'P', 'ruoli', '["POR"]'::jsonb, 'serie_a', 'Alfa', 'fvm', 3)),
    case when p_squadra = 'Gamma' then 'giugno' end, case when p_squadra = 'Gamma' then '2025-06-10'::date end) $$;
create function pg_temp.rose() returns int language sql as $$
  select public.rose_importa('rose.xlsx', repeat('b', 64), '2026-12-01',
    jsonb_build_array(jsonb_build_object('giocatore', 900009, 'squadra', pg_temp.sq('Due'), 'prezzo', 5)),
    jsonb_build_array(jsonb_build_object('giocatore', 900001, 'squadra', pg_temp.sq('Uno'), 'prima', 10, 'prezzo', 12))) $$;
create temp table id (nome text, id int);
grant select on sq to authenticated;
grant all on id to authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

select pg_temp.scatta('inizio');
set local role authenticated;
select pg_temp.entra(1);
insert into id select 'lista', pg_temp.lista('Gamma');
reset role;
select pg_temp.scatta('dopo la lista');
set local role authenticated;
insert into id select 'rose', pg_temp.rose();
create function pg_temp.annulla(p text) returns void language sql as $$
  select public.caricamento_annulla((select id from id where nome = p)) $$;

select pg_temp.entra(2);
select throws_ok($$ select pg_temp.annulla('rose') $$, '42501', null, 'solo l''admin annulla');
select pg_temp.entra(1);
select throws_ok('select public.caricamento_annulla(0)', 'Caricamento inesistente');
select throws_ok($$ select pg_temp.annulla('lista') $$,
  'Non si può più annullare: qualcosa registrato dopo dipende da questi dati', 'un giocatore nuovo è già stato comprato');
reset role;
select isnt((select nome from public.giocatori where id = 900009), null, 'e il tentativo non ha tolto niente');

-- Le rose. Le modifiche fatte a mano qui sotto non fanno parte del caricamento: il motivo si svuota.
select set_config('interno.motivo', '', true);
insert into public.contratti (tesseramento, al) select id, '2028-06-30' from public.tesseramenti where giocatore = 900009;
set local role authenticated;
select throws_ok($$ select pg_temp.annulla('rose') $$,
  'Non si può più annullare: qualcosa registrato dopo dipende da questi dati', 'un acquisto già sotto contratto resta');
reset role;
delete from public.contratti where tesseramento in (select id from public.tesseramenti where giocatore = 900009);
update public.tesseramenti set prezzo = 13 where giocatore = 900001;
set local role authenticated;
select throws_ok($$ select pg_temp.annulla('rose') $$,
  'Non si può più annullare: alcuni di questi dati sono cambiati dopo il caricamento', 'un prezzo corretto dopo non si sovrascrive');
reset role;
update public.tesseramenti set prezzo = 12 where giocatore = 900001;
set local role authenticated;
select lives_ok($$ select pg_temp.annulla('rose') $$, 'altrimenti si annulla');
reset role;
select pg_temp.scatta('rose annullate');
select is((select tesseramenti from foto where quando = 'rose annullate'), (select tesseramenti from foto where quando = 'dopo la lista'),
  'le rose tornano com''erano');
set local role authenticated;
select throws_ok($$ select pg_temp.annulla('rose') $$, 'Questo caricamento è già stato annullato');

-- Le liste: prima l'ultima
insert into id select 'lista 2', pg_temp.lista('Delta');
select throws_ok($$ select pg_temp.annulla('lista') $$,
  'Si annulla solo l''ultimo caricamento di questo tipo: comincia da quello più recente');
select lives_ok($$ select pg_temp.annulla('lista 2') $$, 'l''ultima lista si annulla');
reset role;
select pg_temp.scatta('lista 2 annullata');
select is((select giocatori from foto where quando = 'lista 2 annullata'), (select giocatori from foto where quando = 'dopo la lista'),
  'restano i dati della lista precedente');
set local role authenticated;
select lives_ok($$ select pg_temp.annulla('lista') $$, 'poi anche la prima');
reset role;
select pg_temp.scatta('fine');
select is((select giocatori from foto where quando = 'fine'), (select giocatori from foto where quando = 'inizio'),
  'i giocatori tornano com''erano, chi era uscito compreso');
select is((select fvm from foto where quando = 'fine'), null, 'il FVM di giugno si può salvare di nuovo');
select is_empty($$ select * from public.fvm where fotografia = '2025-06-10' $$, 'e i suoi valori non ci sono più');

-- La classifica
set local role authenticated;
insert into id select 'classifica', public.classifica_importa('classifica.xlsx', repeat('c', 64), 'gennaio', jsonb_agg(
  jsonb_build_object('squadra', id, 'posizione', n, 'giocate', 14, 'vinte', 0, 'pareggiate', 14, 'perse', 0, 'gol', 20)))
  from (select id, row_number() over (order by id) as n from public.squadre) s;
select lives_ok($$ select pg_temp.annulla('classifica') $$, 'si annulla anche la classifica');
select is_empty('select * from public.classifiche', 'e i suoi numeri spariscono');
reset role;

select is((select count(*)::int from public.caricamenti where annullato_il is not null and annullato_da is not null), 4,
  'i caricamenti annullati restano nell''elenco');
select isnt_empty($$ select * from interno.registro where motivo like 'Annullamento del caricamento %' and azione = 'delete' $$,
  'e l''annullamento resta nel registro');

select * from finish();
rollback;
