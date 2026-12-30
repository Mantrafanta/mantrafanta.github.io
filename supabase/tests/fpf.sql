begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- Le soglie, con i casi al limite.
select results_eq($$ select interno.fattore_casa(2026, 0, n) from unnest(array[-51, -50, 0, 49, 50]) n $$,
  'values (-0.5), (0.0), (0.0), (0.0), (0.5)', '−50 e +49 non cambiano niente, −51 toglie e +50 aggiunge');
select results_eq($$ select interno.fattore_casa(2026, p, n) from (values (-0.5, -200), (2, 300), (-0.5, 80), (2, -80)) x (p, n) $$,
  'values (-0.5), (2::numeric), (0.0), (1.5)', 'mai oltre i limiti e un livello alla volta');
select results_eq($$ select interno.fpf_voce(c, o) from (values ('nba', 'NBA 2026'), ('ulmi', null), ('coppa', null), ('multa', null), ('rettifica', null),
    ('dirigenza', 'Dati giugno 2026'), ('dirigenza', 'Dichiarazione 3'), ('asta', null), ('conferma', null), ('contratto', null), ('residuo', null)) x (c, o) $$,
  $$ values ('nba'), ('coppe'), ('coppe'), ('altro'), ('altro'), ('dirigenza'), (null), (null), (null), (null), (null) $$,
  'non contano asta, conferme e bonus dirigenza chiesto in estate');

-- Squadre e persone inventate. Si comincia a maggio 2027.
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-05-10' $$;
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 4) n;
insert into public.utenti (id, nome, triumvirato, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true, false), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false, false),
  ('00000000-0000-0000-0000-000000000003', 'Uno', false, false, false), ('00000000-0000-0000-0000-000000000004', 'Sospeso', false, false, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.mov(p_squadra text, p_data date, p_causale text, p_importo int, p_operazione text default null) returns void language sql as $$
  insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione)
    values (2026, pg_temp.sq(p_squadra), p_data, p_causale, 'Prova', p_importo, p_operazione) $$;
create function pg_temp.riga(p text) returns jsonb language sql as $$
  select r from jsonb_array_elements(public.fpf_leggi()->'righe') r where (r->>'squadra')::int = pg_temp.sq(p) $$;
create function pg_temp.totali(p_uno int, p_due int) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('squadra', id, 'totale', case nome when 'Squadra Uno' then p_uno else p_due end)) from sq $$;
grant select on sq to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

update public.stagioni set asta_il = null where anno = 2027;
select pg_temp.entra(4);
set local role authenticated;
select throws_ok('select public.fpf_leggi()', '42501', null, 'chi è sospeso non vede niente');
select pg_temp.entra(3);
select is(public.fpf_leggi()->'manca',
  '["Mancano i crediti residui di gennaio, da leggere su Leghe", "L''NBA non è ancora confermato", "La prossima asta non ha ancora una data"]'::jsonb,
  'dice tutto ciò che manca');
select is(public.fpf_leggi()->>'stagione', '2026');
select is(pg_temp.riga('Uno')->>'totale', '0', 'si vede anche prima, con ciò che c''è');
select throws_ok('select public.fpf_conferma(''[]'')', '42501', null, 'conferma solo il Triumvirato');
select throws_ok('select public.fpf_annulla(''Prova'')', '42501', null, 'e solo il Triumvirato annulla');

reset role;
update public.stagioni set asta_il = '2027-08-28' where anno = 2027;
insert into public.crediti_leghe (stagione, momento, squadra, crediti, letti_il, autore)
  select 2026, 'gennaio', id, case nome when 'Squadra Uno' then 30 else -20 end, '2027-02-05', '00000000-0000-0000-0000-000000000001' from sq;
select pg_temp.mov('Uno', '2027-02-05', 'trattativa', 1000); -- già nel saldo letto quel giorno
select pg_temp.mov('Uno', '2027-02-06', 'trattativa', 8);
select pg_temp.mov('Uno', '2027-06-08', 'gol', 30, 'Dati giugno 2026');
select pg_temp.mov('Uno', '2027-06-08', 'gettoni', -10, 'Dati giugno 2026');
select pg_temp.mov('Uno', '2027-06-08', 'dirigenza', -40, 'Dati giugno 2026');
select pg_temp.mov('Uno', '2027-06-08', 'coppa', 5);
select pg_temp.mov('Uno', '2027-06-08', 'ulmi', 5);
select pg_temp.mov('Uno', '2027-06-09', 'multa', -5);
select pg_temp.mov('Uno', '2027-08-28', 'trattativa', 7);
select pg_temp.mov('Uno', '2027-08-28', 'dirigenza', 80, 'Dichiarazione 1');
select pg_temp.mov('Uno', '2027-08-28', 'conferma', -100, 'Dichiarazione 1');
select pg_temp.mov('Uno', '2027-08-28', 'asta', -300, 'Acquisto 1');
select pg_temp.mov('Uno', '2027-08-29', 'multa', -5); -- dopo l'asta: conta nel saldo di gennaio dopo
select pg_temp.mov('Uno', '2027-06-10', 'nba', 20, 'NBA 2026');
select pg_temp.mov('Due', '2027-06-10', 'nba', -31, 'NBA 2026');
insert into public.nba (stagione, squadra, posizione, valore_rosa, crediti, base, quota, autore)
  select 2026, id, id, 700, 0, 20, 0, '00000000-0000-0000-0000-000000000002' from sq;
set local role authenticated;

select is(pg_temp.riga('Uno'), jsonb_build_object('squadra', pg_temp.sq('Uno'), 'totale', 50, 'prima', 0, 'dopo', 0.5, 'voci',
  '{"residuo": 30, "trattativa": 15, "gol": 30, "gettoni": -10, "dirigenza": -40, "coppe": 10, "altro": -5, "nba": 20}'::jsonb), 'tutte le voci');
select is((select sum(v.value::int)::int from jsonb_each_text(pg_temp.riga('Uno')->'voci') v), 50, 'le voci danno il totale');
select is(pg_temp.riga('Due')->>'totale', '-51');
select is(pg_temp.riga('Due')->>'dopo', '-0.5');
select is((select count(*)::int from jsonb_object_keys(public.fpf_leggi()->'movimenti')), 10, 'dice quali movimenti ha contato');
select is(public.fpf_leggi()->'manca', '["Si conferma dopo l''asta del 28/08/2027"]'::jsonb);
select pg_temp.entra(2);
select throws_ok('select public.fpf_conferma(pg_temp.totali(50, -51))', 'Si conferma dopo l''asta del 28/08/2027');
reset role;
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-08-29' $$;
set local role authenticated;
select throws_ok('select public.fpf_conferma(pg_temp.totali(50, -50))', 'I dati sono cambiati: ricarica la pagina e controlla di nuovo i totali');
select lives_ok('select public.fpf_conferma(pg_temp.totali(50, -51))');
select throws_ok('select public.fpf_conferma(pg_temp.totali(50, -51))', 'L''FPF è già confermato');
select results_eq('select stagione, totale, prima, dopo from public.fpf order by squadra',
  'values (2027, 50, 0.0, 0.5), (2027, -51, 0.0, -0.5)', 'vale per la stagione che comincia');
select throws_ok('select public.nba_annulla(''Prova'')', 'L''FPF è già confermato con questi numeri: per cambiarli va prima annullato');
select pg_temp.entra(1);
select throws_ok($$ select public.crediti_leghe_salva('gennaio', '2027-02-05', (select jsonb_agg(jsonb_build_object('squadra', id, 'crediti', 0)) from sq)) $$,
  'L''FPF è già confermato con questi numeri: per cambiarli va prima annullato');

reset role;
select pg_temp.mov('Uno', '2027-08-01', 'rettifica', -9);
set local role authenticated;
select pg_temp.entra(3);
select is(pg_temp.riga('Uno')->>'totale', '50', 'una volta confermato non cambia');
select is(public.fpf_leggi()->>'confermato', 'true');
select pg_temp.entra(2);
select throws_ok('select public.fpf_annulla('' '')', 'Scrivi il motivo');
select lives_ok('select public.fpf_annulla(''Manca una rettifica'')');
select is(pg_temp.riga('Uno')->>'totale', '41', 'annullato, si ricalcola');
select public.fpf_conferma(pg_temp.totali(41, -51));

-- Comincia il 2027/28.
reset role;
update public.stagioni set stato = 'chiusa' where anno = 2026;
update public.stagioni set stato = 'in_corso' where anno = 2027;
set local role authenticated;
select is(public.fpf_leggi()->>'stagione', '2026', 'fino a gennaio si vede l''ultimo confermato');
reset role;
insert into public.crediti_leghe (stagione, momento, squadra, crediti, letti_il, autore)
  select 2027, 'gennaio', id, -60, '2028-02-05', '00000000-0000-0000-0000-000000000001' from sq;
set local role authenticated;
select is(public.fpf_leggi()->>'stagione', '2027', 'poi quello che si sta formando');
select is(pg_temp.riga('Uno')->>'prima', '0.0');
select is(pg_temp.riga('Due')->'prima', '-0.5'::jsonb, 'si parte dal fattore casa della stagione in corso');
select is(pg_temp.riga('Due')->'dopo', '-0.5'::jsonb, 'sotto −0,5 non si scende');

select * from finish();
rollback;
