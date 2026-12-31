begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- Squadre e giocatori inventati. Siamo a giugno 2027.
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-06-10' $$;
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000001', 'admin@example.com');
insert into public.utenti (id, nome, admin) values ('00000000-0000-0000-0000-000000000001', 'Admin', true);
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
update public.stagioni set asta_il = '2027-08-28' where anno = 2027;
-- 1 contratto fino al 2028, 2 in scadenza, 3 in scadenza e U21, 4 U21, 5 senza contratto, 6 contratto fino al 2028 ma fuori
-- lista, 7 contratto fino al 2029 e ceduto dall'asta.
insert into public.giocatori (id, nome, reparto, ruoli, serie_a, nato_il)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}', 'Alfa', case when n in (3, 4) then date '2006-01-01' else date '1998-01-01' end
  from generate_series(1, 7) n;
insert into public.tesseramenti (giocatore, squadra, prezzo, al)
  select 900000 + n, pg_temp.sq('Uno'), 100 + n, case n when 7 then date '2027-08-28' end from generate_series(1, 7) n;
insert into public.contratti (tesseramento, dal, al)
  select t.id, '2026-09-01', x.al from (values (1, date '2028-06-30'), (2, '2027-06-30'), (3, '2027-06-30'), (6, '2028-06-30'), (7, '2029-06-30')) x (n, al)
  join public.tesseramenti t on t.giocatore = 900000 + x.n;
insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (900007, pg_temp.sq('Due'), 107, '2027-08-28');

create function pg_temp.carica(p_momento text, p_data date) returns int language sql as $$
  select public.lista_importa('lista.xlsx', repeat('a', 64), (select jsonb_agg(jsonb_build_object('id', 900000 + n, 'nome', 'Giocatore ' || n,
    'reparto', 'D', 'ruoli', array['DC'], 'serie_a', 'Alfa', 'fvm', case p_momento when 'giugno' then 20 else 60 end * n))
    from generate_series(1, 7) n where n <> 6), p_momento, p_data) $$;
create function pg_temp.valori() returns int[] language sql as $$
  select array_agg(prezzo order by giocatore, id) from public.tesseramenti where giocatore between 900001 and 900007 $$;

create temp table c as select pg_temp.carica('giugno', '2027-06-01') as id;
select is(pg_temp.valori(), array[10, 102, 103, 40, 105, 106, 70, 70],
  'a giugno contratti e U21 prendono il FVM, chi è in scadenza no; senza FVM resta il prezzo; chi è ceduto porta il valore nuovo');
create function pg_temp.costi() returns int[] language sql as $$
  select array_agg(costo order by giocatore, id) from public.tesseramenti where giocatore between 900001 and 900007 $$;
select is(pg_temp.costi(), array[101, null, null, 104, null, null, 107, 107], 'il costo di chi prende il FVM resta da parte');
select is((select sum(valore)::int from interno.valori_giugno(2026, '2027-06-10')), 10 + 102 + 103 + 40 + 105 + 106 + 70, 'l''NBA conta gli stessi valori');
select is_empty('select * from public.movimenti', 'il nuovo valore non costa crediti');
select lives_ok('select public.caricamento_annulla((select id from c))', 'il caricamento si annulla');
select is(pg_temp.valori(), array[101, 102, 103, 104, 105, 106, 107, 107], 'e tornano i valori di prima');
select is(pg_temp.costi(), array_fill(null::int, array[8]), 'e il costo non è più a parte');

select pg_temp.carica('giugno', '2027-06-01');
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-08-27' $$;
select lives_ok($$ select pg_temp.carica('agosto', '2027-08-27') $$, 'ad agosto si salva un altro FVM');
select is(pg_temp.valori(), array[10, 102, 103, 40, 105, 106, 70, 70], 'ma i valori restano quelli di giugno');

create temp table r as select public.rose_importa('rose.xlsx', repeat('b', 64), null, '[]', jsonb_build_array(
  jsonb_build_object('giocatore', 900001, 'squadra', pg_temp.sq('Uno'), 'prima', 101, 'prezzo', 90),
  jsonb_build_object('giocatore', 900005, 'squadra', pg_temp.sq('Uno'), 'prima', 105, 'prezzo', 95))) as id;
select results_eq('select prezzo, costo from public.tesseramenti where giocatore in (900001, 900005) order by giocatore',
  'values (10, 90), (95, null)', 'il file delle rose cambia il costo, non il FVM');
select public.caricamento_annulla((select id from r));
select results_eq('select prezzo, costo from public.tesseramenti where giocatore in (900001, 900005) order by giocatore',
  'values (10, 101), (105, null)', 'e annullandolo torna il costo di prima');

select * from finish();
rollback;
