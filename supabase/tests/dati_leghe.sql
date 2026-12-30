begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

-- Squadre e persone inventate. Siamo a giugno 2027.
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-06-10' $$;
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 3) n;
insert into public.utenti (id, nome, triumvirato, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true, false),
  ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false, false),
  ('00000000-0000-0000-0000-000000000003', 'Sospeso', false, false, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
-- Uno promette il 1° posto e arriva seconda, Due promette il 5° e arriva prima.
create function pg_temp.giugno(p_uno jsonb default '{}', p_due jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('squadra', pg_temp.sq('Uno'), 'gol', 50, 'posizione', 2, 'pareggiate', 8, 'perse', 11, 'gettoni', 2, 'obiettivo', 1) || p_uno,
    jsonb_build_object('squadra', pg_temp.sq('Due'), 'gol', 46, 'posizione', 1, 'pareggiate', 12, 'perse', 9, 'gettoni', 0, 'obiettivo', 5) || p_due) $$;
create function pg_temp.gennaio(p_uno int, p_due int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('squadra', pg_temp.sq('Uno'), 'gol', p_uno), jsonb_build_object('squadra', pg_temp.sq('Due'), 'gol', p_due)) $$;
create function pg_temp.crediti(p_uno int, p_due int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('squadra', pg_temp.sq('Uno'), 'crediti', p_uno), jsonb_build_object('squadra', pg_temp.sq('Due'), 'crediti', p_due)) $$;
create function pg_temp.saldo(p_causale text, p_chi text) returns int language sql as $$
  select coalesce(sum(importo), 0)::int from public.movimenti where causale = p_causale and squadra = pg_temp.sq(p_chi) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;
-- Come nei dati iniziali: 20 gol di Uno già accreditati.
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo)
  values (2026, pg_temp.sq('Uno'), '2026-12-22', 'gol', 'Gol fino alla giornata 14', 20);
insert into public.caricamenti (id, tipo, file, impronta, autore) overriding system value
  values (900001, 'classifica', 'c.xlsx', repeat('d', 64), '00000000-0000-0000-0000-000000000001');
insert into public.classifiche (caricamento, stagione, momento, squadra, posizione, giocate, vinte, pareggiate, perse, gol) values
  (900001, 2026, 'giugno', pg_temp.sq('Uno'), 2, 36, 17, 8, 11, 50), (900001, 2026, 'giugno', pg_temp.sq('Due'), 1, 36, 15, 12, 9, 45);

set local role anon;
select throws_ok('select * from public.dati_leghe', '42501', null, 'senza accesso non si leggono');
set local role authenticated;
select pg_temp.entra(3);
select is_empty('select * from public.crediti_leghe', 'chi è sospeso non vede i crediti');
select pg_temp.entra(2);
select throws_ok($$ select public.dati_leghe_conferma('giugno', '2027-06-08', pg_temp.giugno()) $$, '42501', null, 'li conferma solo l''admin');
select throws_ok($$ select public.crediti_leghe_salva('gennaio', '2027-02-05', pg_temp.crediti(1, 2)) $$, '42501', null, 'e i crediti li scrive l''admin');
select pg_temp.entra(1);

-- ----------------------------------------------------------- Gennaio
select throws_ok($$ select public.dati_leghe_conferma('marzo', '2027-01-05', pg_temp.gennaio(25, 18)) $$, 'Scegli se sono i dati di gennaio o di giugno');
select throws_ok($$ select public.dati_leghe_conferma('gennaio', '2027-06-11', pg_temp.gennaio(25, 18)) $$,
  'La data deve essere nella stagione 2026/27 e non nel futuro');
select throws_ok($$ select public.dati_leghe_conferma('gennaio', '2027-01-05', pg_temp.gennaio(25, null)) $$, 'Mancano dei dati di Squadra Due');
select throws_ok($$ select public.dati_leghe_conferma('gennaio', '2027-01-05', pg_temp.gennaio(19, 18)) $$,
  'Squadra Uno ha meno gol di quelli già accreditati: controlla il numero');
select lives_ok($$ select public.dati_leghe_conferma('gennaio', '2027-01-05', pg_temp.gennaio(25, 18)) $$, 'a gennaio bastano i gol');
select is(pg_temp.saldo('gol', 'Uno'), 25, 'si aggiunge solo ciò che mancava');
select is(pg_temp.saldo('gol', 'Due'), 18, 'e tutto a chi non aveva niente');
select throws_ok($$ select public.dati_leghe_conferma('gennaio', '2027-01-05', pg_temp.gennaio(25, 18)) $$,
  'Questi dati sono già stati confermati: per cambiarli annulla prima la conferma', 'una volta sola');

select throws_ok($$ select public.crediti_leghe_salva('gennaio', '2027-06-01', pg_temp.crediti(1, 2)) $$,
  'Il giorno in cui li hai letti deve essere tra 01/01/2027 e 30/04/2027, e non nel futuro');
select throws_ok($$ select public.crediti_leghe_salva('gennaio', '2027-02-05', pg_temp.crediti(1, 2) - 1) $$, 'Mancano i crediti di Squadra Due');
select public.crediti_leghe_salva('gennaio', '2027-02-05', pg_temp.crediti(1, 2));
select public.crediti_leghe_salva('gennaio', '2027-02-05', pg_temp.crediti(-3, 0));
select results_eq('select crediti from public.crediti_leghe order by squadra', 'values (-3), (0)', 'si riscrivono; possono essere zero o negativi');

-- ------------------------------------------------------------ Giugno
select throws_ok($$ select public.crediti_leghe_salva('giugno', '2027-06-10', pg_temp.crediti(1, 2)) $$,
  'Prima conferma i dati di fine stagione e riporta i crediti su Leghe', 'i crediti di giugno vengono dopo');
select throws_ok($$ select public.dati_leghe_conferma('giugno', '2027-06-08', pg_temp.giugno('{"perse": null}')) $$, 'Mancano dei dati di Squadra Uno');
select throws_ok($$ select public.dati_leghe_conferma('giugno', '2027-06-08', pg_temp.giugno('{"posizione": 1}')) $$, 'Le posizioni finali devono essere tutte diverse');
select throws_ok($$ select public.dati_leghe_conferma('giugno', '2027-06-08', pg_temp.giugno('{"posizione": 3}')) $$, 'La posizione di Squadra Uno deve essere tra 1 e 2');
select throws_ok($$ select public.dati_leghe_conferma('giugno', '2027-06-08', pg_temp.giugno('{"perse": 30}')) $$,
  'Pareggi e sconfitte di Squadra Uno sono più delle 36 giornate');
select throws_ok($$ select public.dati_leghe_conferma('giugno', '2027-06-08', pg_temp.giugno('{"gettoni": 3}')) $$, 'Squadra Uno ha 3 gettoni, il massimo è 2');
select public.dati_leghe_conferma('giugno', '2027-06-08', pg_temp.giugno());
select results_eq($$ select importo from public.movimenti where descrizione = 'Gol della seconda parte' order by squadra $$, 'values (25), (28)',
  'i gol di giugno sono il totale meno quelli già accreditati');
select results_eq($$ select importo, descrizione from public.movimenti where causale = 'dirigenza' $$,
  $$ values (-160, 'Obiettivo mancato: promesso il 1° posto, arrivata 2ª') $$, 'chi manca l''obiettivo restituisce il 200%; chi fa meglio no');
select results_eq($$ select squadra, importo from public.movimenti where causale = 'gettoni' $$, $$ select pg_temp.sq('Uno'), -10 $$, '5 crediti per gettone');
select results_eq($$ select a_mano from public.dati_leghe where momento = 'giugno' order by squadra $$, 'values (false), (true)', 'resta segnato chi non coincide con il file');
select pg_temp.entra(2);
select is((select count(*)::int from public.dati_leghe), 4, 'una volta confermati li vedono tutti');
select pg_temp.entra(1);
select throws_ok($$ select public.crediti_leghe_salva('giugno', '2027-06-07', pg_temp.crediti(1, 2)) $$,
  'Leggi i crediti dopo aver riportato su Leghe quelli di fine stagione');
select lives_ok($$ select public.crediti_leghe_salva('giugno', '2027-06-08', pg_temp.crediti(1, 2)) $$);

-- ------------------------------------------------------- Annullamento
select throws_ok($$ select public.dati_leghe_annulla('gennaio', 'Prova') $$, 'I dati di giugno partono da questi: annulla prima quelli');
select throws_ok($$ select public.dati_leghe_annulla('giugno', ' ') $$, 'Scrivi il motivo');
select public.dati_leghe_annulla('giugno', 'Classifica corretta');
select results_eq($$ select pg_temp.saldo('gol', 'Uno'), pg_temp.saldo('dirigenza', 'Uno'), pg_temp.saldo('gettoni', 'Uno') $$, 'values (25, 0, 0)',
  'annullando, i crediti tornano com''erano');

-- L'obiettivo dichiarato nell'app vince su quello scritto a mano.
reset role;
insert into public.dichiarazioni (tipo, squadra, stagione, stato, obiettivo, autore, inviata_il, decisa_il)
  values ('estiva', pg_temp.sq('Uno'), 2026, 'approvata', 2, '00000000-0000-0000-0000-000000000001', now(), now());
set local role authenticated;
select public.dati_leghe_conferma('giugno', '2027-06-08', pg_temp.giugno());
select results_eq($$ select obiettivo from public.dati_leghe where momento = 'giugno' order by squadra $$, 'values (2), (5)', 'vale l''obiettivo della dichiarazione');
select is(pg_temp.saldo('dirigenza', 'Uno'), 0, 'e se è raggiunto non si restituisce niente');
select is(pg_temp.saldo('gol', 'Due'), 46, 'dopo una nuova conferma i gol non si contano due volte');

select * from finish();
rollback;
