begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- Squadre, persone e giocatori inventati.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 5) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', null, false, true, false), ('00000000-0000-0000-0000-000000000002', 'Triumviro', null, true, false, false),
  ('00000000-0000-0000-0000-000000000003', 'Uno', pg_temp.sq('Uno'), false, false, false), ('00000000-0000-0000-0000-000000000005', 'Sospeso', null, false, false, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
insert into public.giocatori (id, nome, reparto, ruoli) values (900001, 'Verdi', 'A', '{PC}'), (900002, 'Neri', 'A', '{PC}');
insert into public.tesseramenti (giocatore, squadra, prezzo) values (900001, pg_temp.sq('Uno'), 5), (900002, pg_temp.sq('Due'), 5);
insert into public.sessioni (nome, dal, al) values ('Prova', interno.oggi() - 1, interno.oggi() + 20);
create temp table inizio as select max(id) id from interno.registro;
create function pg_temp.voci() returns table (tipo text, titolo text, testo text, prima text, dopo text, motivo text, chi text) language sql as $$
  select x->>'tipo', x->>'titolo', x->>'testo', x->>'prima', x->>'dopo', x->>'motivo', x->>'chi'
  from jsonb_array_elements(public.registro_leggi(p_quante => 5000)) with ordinality e (x, n)
  where (x->>'id')::bigint > (select id from inizio) order by n $$;
create function pg_temp.ultima() returns text language sql as $$ select tipo || ': ' || titolo from pg_temp.voci() limit 1 $$;
create function pg_temp.quante() returns int language sql as $$ select count(*)::int from pg_temp.voci() $$;
grant select on sq, inizio to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.entra(5);
set local role authenticated;
select throws_ok('select public.registro_leggi()', '42501', null, 'chi è sospeso non legge il registro');
reset role;

-- Una trattativa: la bozza non compare, poi ogni passaggio sì.
select pg_temp.entra(3);
insert into public.trattative (id, proponente, altra, crediti_proponente, effetto_il, autore)
  overriding system value values (990001, pg_temp.sq('Uno'), pg_temp.sq('Due'), 4, interno.oggi(), '00000000-0000-0000-0000-000000000003');
insert into public.trattative_giocatori (trattativa, giocatore, da) values (990001, 900001, pg_temp.sq('Uno')), (990001, 900002, pg_temp.sq('Due'));
update public.trattative set crediti_proponente = 5 where id = 990001;
set local role authenticated;
select is(pg_temp.quante(), 0, 'le bozze non compaiono nel registro, nemmeno a chi le scrive');
reset role;
update public.trattative set stato = 'proposta', sessione = (select max(id) from public.sessioni), proposta_il = now() where id = 990001;
set local role authenticated;
select results_eq($$ select titolo, testo, chi from pg_temp.voci() $$, $$ values ('Trattativa proposta', 'Verdi + 5 cr ⇄ Neri', 'Uno') $$);
reset role;
select pg_temp.entra(2);
select set_config('interno.motivo', 'Crediti sbagliati', true);
update public.trattative set stato = 'respinta' where id = 990001;
select results_eq($$ select titolo, motivo, chi from pg_temp.voci() limit 1 $$, $$ values ('Trattativa respinta', 'Crediti sbagliati', 'Triumviro') $$);
insert into public.trattative (id, proponente, altra, crediti_proponente, effetto_il, stato, sessione, proposta_il, autore)
  overriding system value select 990002, pg_temp.sq('Uno'), pg_temp.sq('Due'), 4, interno.oggi(), 'approvata', max(id), now(), '00000000-0000-0000-0000-000000000003' from public.sessioni;
update public.trattative set crediti_proponente = 3 where id = 990002;
select results_eq($$ select titolo, prima, dopo, motivo from pg_temp.voci() limit 1 $$,
  $$ values ('Crediti di una trattativa corretti', '4 cr e 0 cr', '3 cr e 0 cr', 'Crediti sbagliati') $$, 'una correzione è una riga nuova, con prima e dopo');
insert into public.trattative_esiti (trattativa, testo, paga, importo, autore) values (990002, 'Ha segnato 20 gol', pg_temp.sq('Due'), 3, '00000000-0000-0000-0000-000000000002');
select results_eq($$ select titolo, testo, dopo from pg_temp.voci() limit 1 $$, $$ values ('Condizioni controllate', 'Ha segnato 20 gol', 'Squadra Due paga 3 cr') $$);

-- Le dichiarazioni compaiono solo da approvate.
select set_config('interno.motivo', '', true);
create temp table n as select pg_temp.quante() as n;
grant select on n to authenticated;
insert into public.dichiarazioni (id, tipo, squadra, stagione, autore) overriding system value
  select 990001, 'estiva', pg_temp.sq('Uno'), max(anno), '00000000-0000-0000-0000-000000000003' from public.stagioni;
update public.dichiarazioni set stato = 'inviata', inviata_il = now() where id = 990001;
select is(pg_temp.quante(), (select n from n), 'una dichiarazione da approvare non compare');
update public.dichiarazioni set stato = 'approvata', decisa_il = now(), decisa_da = '00000000-0000-0000-0000-000000000002' where id = 990001;
select is(pg_temp.ultima(), 'dichiarazioni: Dichiarazione estiva approvata');
select set_config('interno.motivo', 'Manca un U21', true);
update public.dichiarazioni set stato = 'bozza', decisa_il = null, decisa_da = null where id = 990001;
select results_eq($$ select titolo, motivo from pg_temp.voci() limit 1 $$, $$ values ('Dichiarazione estiva riaperta', 'Manca un U21') $$);

-- Crediti, euro, file.
select pg_temp.entra(1);
select set_config('interno.motivo', '', true);
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, autore)
  select anno, pg_temp.sq('Uno'), interno.oggi(), x.causale, x.descrizione, 20, '00000000-0000-0000-0000-000000000001'
  from public.stagioni, (values ('coppa', 'Coppa vinta'), ('asta', 'Acquisto di prova')) x (causale, descrizione) where stato = 'in_corso';
select results_eq($$ select titolo, testo, dopo from pg_temp.voci() limit 1 $$, $$ values ('Coppa vinta', 'Squadra Uno', '+20 cr') $$, 'gli acquisti non compaiono uno per uno');
insert into public.cassa (stagione, squadra, data, tipo, importo, nota, autore)
  select anno, pg_temp.sq('Uno'), interno.oggi(), 'versamento', 4050, 'Prima quota', '00000000-0000-0000-0000-000000000001' from public.stagioni where stato = 'in_corso';
select results_eq($$ select tipo, titolo, testo, dopo from pg_temp.voci() limit 1 $$, $$ values ('euro', 'Versamento', 'Squadra Uno, Prima quota', '40,50 €') $$);
insert into public.caricamenti (tipo, file, impronta, autore) values ('rose', 'prova.xlsx', repeat('a', 64), '00000000-0000-0000-0000-000000000001');
select results_eq($$ select titolo, testo from pg_temp.voci() limit 1 $$, $$ values ('Rose: file caricato', 'prova.xlsx') $$);
insert into public.crediti_leghe (stagione, momento, squadra, crediti, letti_il, autore)
  select anno, 'gennaio', s.id, 100, interno.oggi(), '00000000-0000-0000-0000-000000000001' from public.stagioni, sq s where stato = 'in_corso';
select is((select count(*)::int from pg_temp.voci() where titolo = 'Crediti letti su Leghe'), 1, 'tutte le squadre insieme sono una riga sola');

-- Stagione e impostazioni.
select set_config('interno.motivo', 'Votato dalla Lega', true);
update public.parametri set valore = valore + 1 where stagione = (select anno from public.stagioni where stato = 'in_corso') and chiave = 'rosa_max';
select results_eq($$ select titolo, prima, dopo, motivo from pg_temp.voci() limit 1 $$, $$ values ('Giocatori massimi', '40 giocatori', '41 giocatori', 'Votato dalla Lega') $$);
update public.stagioni set asta_il = make_date(anno, 8, 20) where stato = 'in_corso';
select results_eq($$ select titolo, dopo from pg_temp.voci() limit 1 $$,
  $$ select 'Data dell''asta', to_char(make_date(anno, 8, 20), 'DD/MM/YYYY') from public.stagioni where stato = 'in_corso' $$);
update public.sessioni set al = null where nome = 'Prova';
select is(pg_temp.ultima(), 'stagione: Sessione di mercato cambiata');
update public.utenti set triumvirato = true where nome = 'Uno';
select results_eq($$ select titolo, testo, prima, dopo from pg_temp.voci() limit 1 $$,
  $$ values ('Accesso cambiato', 'Uno', 'Squadra Uno', 'Squadra Uno, Triumvirato') $$);
update public.utenti set triumvirato = false where nome = 'Uno';

-- Filtri e pagine.
select pg_temp.entra(3);
set local role authenticated;
select ok(jsonb_array_length(public.registro_leggi(p_squadra => pg_temp.sq('Due'), p_tipo => 'trattative')) = 5, 'per squadra e tipo');
select is_empty($$ select from jsonb_array_elements(public.registro_leggi(p_persona => '00000000-0000-0000-0000-000000000003')) x where x->>'chi' <> 'Uno' $$, 'per persona');
select is(public.registro_leggi(p_dal => current_date + 5), '[]'::jsonb, 'per periodo');
select is(public.registro_leggi(p_quante => 1, p_prima_di => (public.registro_leggi(p_quante => 1)->0->>'id')::bigint), jsonb_build_array(public.registro_leggi(p_quante => 2)->1),
  'la pagina dopo comincia dove finisce la prima');

-- Il regolamento: lo legge chi ha l'accesso, lo scrive solo l'admin.
create function pg_temp.anno() returns int language sql as $$ select anno from public.stagioni where stato = 'in_corso' $$;
grant execute on function pg_temp.anno() to authenticated;
select throws_ok($$ select public.regolamento_salva(pg_temp.anno(), '# 1. Prova', null) $$, '42501', null, 'un presidente non lo cambia');
select pg_temp.entra(1);
select throws_ok($$ select public.regolamento_salva(pg_temp.anno(), '  ', null) $$, 'Scrivi il testo del regolamento');
select lives_ok($$ select public.regolamento_salva(pg_temp.anno(), '# 1. Prova', 'Nessuna') $$, 'l''admin lo carica');
select lives_ok($$ select public.regolamento_salva(pg_temp.anno(), '# 1. Prova nuova', ' ') $$, 'e lo aggiorna');
select throws_ok('insert into public.regolamenti (stagione, testo) values (2020, ''x'')', '42501', null, 'mai direttamente');
select pg_temp.entra(3);
select results_eq('select testo, differenze from public.regolamenti where stagione = pg_temp.anno()', $$ values ('# 1. Prova nuova', null) $$, 'i presidenti lo leggono');
select is(pg_temp.ultima(), 'impostazioni: Regolamento aggiornato');
select pg_temp.entra(5);
select is_empty('select * from public.regolamenti', 'chi è sospeso no');

select * from finish();
rollback;
