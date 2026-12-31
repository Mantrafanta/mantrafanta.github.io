begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- Gli esempi del punto 5.5 delle specifiche: 1°, 5°, 6°, 10° e somma.
create function pg_temp.esempio(p_differenza int) returns table (primo int, quinto int, sesto int, ultimo int, somma int) language sql as $$
  select max(base + quota) filter (where posizione = 1), max(base + quota) filter (where posizione = 5),
    max(base + quota) filter (where posizione = 6), max(base + quota) filter (where posizione = 10), sum(base + quota)::int
  from interno.nba_quote(7000 - p_differenza, 7000, 20, 10) $$;
select results_eq('select * from pg_temp.esempio(1100)', 'values (20, 100, 120, 200, 1100)', '+1.100');
select results_eq('select * from pg_temp.esempio(400)', 'values (-50, 30, 50, 130, 400)', '+400');
select results_eq('select * from pg_temp.esempio(-400)', 'values (-130, -50, -30, 50, -400)', '−400');
select results_eq('select * from pg_temp.esempio(-1100)', 'values (-200, -120, -100, -20, -1100)', '−1.100');
select results_eq('select * from pg_temp.esempio(0)', 'values (0, 0, 0, 0, 0)', 'a 7.000 esatti nessuno riceve niente');
select results_eq('select * from pg_temp.esempio(403)', 'values (-50, 30, 50, 131, 403)', 'i crediti che avanzano vanno agli ultimi');
select results_eq('select quota from interno.nba_quote(6597, 7000, 20, 10)', 'values (-70), (-70), (-70), (-70), (-70), (-70), (-70), (-69), (-69), (-69)',
  'uno a testa, partendo dall''ultima');
select is_empty($$ select d from generate_series(-1500, 1500, 7) d where (select somma from pg_temp.esempio(d)) <> d $$, 'la somma è sempre la differenza');

-- Squadre, persone e giocatori inventati. Siamo a giugno 2027.
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-06-10' $$;
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 2) n;
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
update public.stagioni set asta_il = '2027-08-28' where anno = 2027;
-- Di Uno: 1 sotto contratto fino al 2028, 2 U21, 3 al prezzo, 4 come 1 ma fuori lista. Di Due: 5, in prestito a Uno e con
-- il contratto in scadenza.
insert into public.giocatori (id, nome, reparto, ruoli, nato_il)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}', case n when 2 then date '2005-08-29' when 3 then date '2005-08-28' end from generate_series(1, 5) n;
insert into public.tesseramenti (giocatore, squadra, prezzo)
  select 900000 + n, pg_temp.sq(case n when 5 then 'Due' else 'Uno' end), 100 * n from generate_series(1, 5) n;
insert into public.contratti (tesseramento, al) select id, date '2028-06-30' from public.tesseramenti where giocatore in (900001, 900004)
  union all select id, date '2027-06-30' from public.tesseramenti where giocatore = 900005;
insert into public.prestiti (tesseramento, squadra, al) select id, pg_temp.sq('Uno'), '2027-06-30' from public.tesseramenti where giocatore = 900005;
create function pg_temp.dati(p_uno int, p_due int) returns void language sql as $$
  select public.dati_leghe_conferma('giugno', '2027-06-08', (select jsonb_agg(jsonb_build_object('squadra', id, 'gol', 0, 'posizione',
    case nome when 'Squadra Uno' then p_uno else p_due end, 'pareggiate', 0, 'perse', 0, 'gettoni', 0)) from sq)) $$;
create function pg_temp.crediti(p_uno int, p_due int) returns void language sql as $$
  select public.crediti_leghe_salva('giugno', '2027-06-10', (select jsonb_agg(jsonb_build_object('squadra', id, 'crediti',
    case nome when 'Squadra Uno' then p_uno else p_due end)) from sq)) $$;
create function pg_temp.importi(p_uno int, p_due int) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('squadra', id, 'importo', case nome when 'Squadra Uno' then p_uno else p_due end)) from sq $$;
grant select on sq to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.entra(1);
select throws_ok('select public.nba_anteprima()', '42501', null, 'l''NBA è del Triumvirato');
select throws_ok('select public.nba_conferma(''[]'')', '42501', null, 'anche la conferma');
select pg_temp.entra(2);
select is(public.nba_anteprima()->>'manca', 'Prima l''admin conferma i dati di fine stagione');
select pg_temp.entra(1);
select pg_temp.dati(1, 2);
select pg_temp.entra(2);
select is(public.nba_anteprima()->>'manca', 'Manca il FVM di giugno: l''admin deve caricare la lista calciatori');
reset role;
insert into public.fotografie values ('2027-06-05', 'giugno');
insert into public.fvm select '2027-06-05', 900000 + n, 10 * n from unnest(array[1, 2, 3, 5]) n;
set local role authenticated;
select is(public.nba_anteprima()->>'manca', 'Mancano i crediti residui di giugno, da leggere su Leghe');
select pg_temp.entra(1);
select pg_temp.crediti(50, -30);
select pg_temp.entra(2);

-- Uno: 10 + 20 + 300 + 400 = 730, più 50. Due: 500 - 30. Totale 1.250: mancano 5.750.
select results_eq($$ select r->>'valore_rosa', r->>'crediti' from jsonb_array_elements(public.nba_anteprima()->'righe') r $$,
  $$ values ('730', '50'), ('500', '-30') $$, 'contratti e U21 al FVM di giugno, gli altri e chi è in scadenza al prezzo; il prestito conta per chi lo possiede');
select is(public.nba_anteprima()->'senza_fvm', '["Giocatore 4"]'::jsonb, 'chi non è più in lista vale il prezzo ed è segnalato');
select is((select sum((r->>'importo')::int)::int from jsonb_array_elements(public.nba_anteprima()->'righe') r), 5750, 'la somma riporta la Lega a 7.000');
select throws_ok($$ select public.nba_conferma(pg_temp.importi(1, 2)) $$, 'I dati sono cambiati: ricarica la pagina e controlla di nuovo gli importi',
  'si conferma solo ciò che si è visto');
select lives_ok($$ select public.nba_conferma(pg_temp.importi(2865, 2885)) $$, 'lo stacco è 20 e la seconda riceve di più');
select results_eq($$ select importo, operazione from public.movimenti where causale = 'nba' order by squadra $$,
  $$ values (2865, 'NBA 2026'), (2885, 'NBA 2026') $$, 'un movimento per squadra');
select throws_ok($$ select public.nba_conferma(pg_temp.importi(2865, 2885)) $$, 'L''NBA di questa stagione è già confermato');
select pg_temp.entra(1);
select is((select count(*)::int from public.nba), 2, 'una volta confermato lo vedono tutti');
select throws_ok($$ select pg_temp.crediti(1, 1) $$, 'L''NBA è già confermato con questi numeri: per cambiarli va prima annullato');
select throws_ok($$ select public.dati_leghe_annulla('giugno', 'Prova') $$, 'L''NBA è già confermato con questi numeri: per cambiarli va prima annullato');
select throws_ok($$ select public.nba_annulla('Prova') $$, '42501', null, 'annulla solo il Triumvirato');
select pg_temp.entra(2);
select public.nba_annulla('Saldo letto male');
select results_eq($$ select sum(importo)::int from public.movimenti where causale = 'nba' $$, 'values (0)', 'annullando, i movimenti si compensano');

-- Se dopo la lettura cambia qualcosa, i saldi vanno riletti.
reset role;
update public.crediti_leghe set salvati_il = now() - interval '1 hour';
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo) values (2026, pg_temp.sq('Uno'), '2027-07-20', 'trattativa', 'Futura', 5);
set local role authenticated;
select is(public.nba_anteprima()->'manca', 'null'::jsonb, 'un movimento con una data futura non conta');
reset role;
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo) values (2026, pg_temp.sq('Uno'), '2027-06-10', 'trattativa', 'Di oggi', 5);
set local role authenticated;
select is(public.nba_anteprima()->>'manca', 'Rose o crediti sono cambiati dopo la lettura di giugno: controlla i saldi su Leghe e salvali di nuovo');
select pg_temp.entra(1);
select lives_ok($$ select pg_temp.crediti(50, -30) $$, 'salvandoli di nuovo');
select pg_temp.entra(2);
select is(public.nba_anteprima()->'manca', 'null'::jsonb, 'si può calcolare');

select * from finish();
rollback;
