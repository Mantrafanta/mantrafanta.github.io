begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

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
-- La stagione in corso oggi, che finisce il prossimo 30 giugno.
create function pg_temp.anno() returns int language sql as $$ select extract(year from pg_temp.oggi() - interval '6 months')::int $$;

-- Di Uno: 1-5, il 5 senza FVM di agosto. 6 è di Due.
insert into public.giocatori (id, nome, reparto, ruoli) select 900000 + n, 'Giocatore ' || n, 'D', '{DC}' from generate_series(1, 6) n;
insert into public.tesseramenti (giocatore, squadra, prezzo)
  select 900000 + n, pg_temp.sq(case n when 6 then 'Due' else 'Uno' end), 5 from generate_series(1, 6) n;
insert into public.stagioni (anno) values (pg_temp.anno()) on conflict do nothing;
insert into public.parametri (stagione, chiave, valore)
  select pg_temp.anno(), chiave, valore from public.parametri where stagione = 2027 on conflict do nothing;
delete from public.fotografie where extract(year from data) between pg_temp.anno() and pg_temp.anno() + 1;
insert into public.fotografie values (make_date(pg_temp.anno(), 6, 10), 'giugno'), (make_date(pg_temp.anno(), 8, 20), 'agosto');
insert into public.fvm select make_date(pg_temp.anno(), 8, 20), 900000 + n, 10 + n from generate_series(1, 6) n where n <> 5;
insert into public.fvm select make_date(pg_temp.anno(), 6, 10), 900000 + n, 90 from generate_series(1, 6) n;
create function pg_temp.d() returns int language sql security definer as $$ select max(id) from public.dichiarazioni $$;
create function pg_temp.scegli(variadic n int[]) returns int language sql as $$
  select public.clausole_dichiara(array(select 900000 + x from unnest(n) x)) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;
update public.stagioni set asta_il = null, dichiarazioni_al = null, contratti_al = null;

set local role anon;
select throws_ok('select pg_temp.scegli(1, 2, 3)', '42501', null, 'senza accesso no');
set local role authenticated;
select pg_temp.entra(4);
select throws_ok('select pg_temp.scegli(1, 2, 3)', '42501', null, 'chi è sospeso nemmeno');
select pg_temp.entra(1);
select is_empty('select * from public.clausole_giocatori()', 'fuori dal periodo non c''è niente da scegliere');
select throws_ok('select pg_temp.scegli(1, 2, 3)', 'Le clausole si scelgono dopo il mercato di gennaio, dal giorno deciso dal Triumvirato');

-- ----------------------------------------------------------- Le date
select pg_temp.entra(3);
reset role;
insert into public.stagioni (anno) values (2090);
set local role authenticated;
select throws_ok($$ select public.stagione_calendario(2090, '2090-08-28', null, null, null, '2091-07-01') $$, 'Le clausole si scelgono dopo l''asta e decadono il 1° luglio');
select throws_ok($$ select public.stagione_calendario(2090, null, null, null, null, '2091-02-10') $$, 'Manca la data dell''asta');
select lives_ok($$ select public.stagione_calendario(2090, '2090-08-28', null, null, null, '2091-02-10') $$, 'il Triumvirato fissa il giorno');
select is((select clausole_dal from public.stagioni where anno = 2090), '2091-02-10'::date, 'e resta scritto');
reset role;
-- Le date vere dell'asta dipendono da oggi: per la prova basta che il periodo sia aperto.
alter table public.stagioni drop constraint stagioni_check, drop constraint stagioni_clausole;
update public.stagioni set clausole_dal = pg_temp.oggi() where anno = pg_temp.anno();
set local role authenticated;

-- ------------------------------------------------------------- La scelta
select pg_temp.entra(1);
select results_eq('select giocatore - 900000, fvm, importo from public.clausole_giocatori()',
  'values (1, 11, 22), (2, 12, 24), (3, 13, 26), (4, 14, 28), (5, null, null)', 'il doppio del FVM di agosto, non di giugno');
select throws_ok('select pg_temp.scegli(1, 2)', 'Scegli 3 giocatori');
select throws_ok('select pg_temp.scegli(1, 2, 2)', 'Scegli 3 giocatori', 'tutti diversi');
select throws_ok('select pg_temp.scegli(1, 2, 6)', 'Uno dei giocatori non è più tuo o non aveva un FVM ad agosto: ricarica la pagina');
select throws_ok('select pg_temp.scegli(1, 2, 5)', 'Uno dei giocatori non è più tuo o non aveva un FVM ad agosto: ricarica la pagina', 'senza FVM non si calcola');
select lives_ok('select pg_temp.scegli(1, 2, 3)', 'tre sì');
select throws_ok('select pg_temp.scegli(1, 2, 4)', 'C''è già una scelta che aspetta il Triumvirato: ritirala per cambiarla');
select pg_temp.entra(2);
select is_empty('select * from public.dichiarazioni', 'prima dell''approvazione gli altri non la vedono');

-- ---------------------------------------------------------- Approvazione
select pg_temp.entra(3);
select lives_ok('select public.dichiarazione_approva(pg_temp.d())', 'il Triumvirato approva');
select pg_temp.entra(2);
select results_eq('select giocatore - 900000, importo from public.dichiarazioni_giocatori order by 1', 'values (1, 22), (2, 24), (3, 26)', 'e la vedono tutti');
select pg_temp.entra(1);
select lives_ok('select pg_temp.scegli(1, 2, 4)', 'si può cambiare');
select is((select count(*)::int from public.dichiarazioni where stato = 'approvata'), 1, 'e fino all''approvazione valgono quelle di prima');
select pg_temp.entra(3);
select lives_ok('select public.dichiarazione_approva(pg_temp.d())', 'approvata la nuova');
select results_eq($$ select giocatore - 900000 from public.dichiarazioni d join public.dichiarazioni_giocatori on dichiarazione = d.id
  where stato = 'approvata' order by 1 $$, 'values (1), (2), (4)', 'vale solo quella');
select pg_temp.entra(1);
select pg_temp.scegli(1, 2, 3);
reset role;
update public.tesseramenti set al = pg_temp.oggi() where giocatore = 900003;
set local role authenticated;
select pg_temp.entra(3);
select throws_ok('select public.dichiarazione_approva(pg_temp.d())', 'Un giocatore non è più della squadra, o il suo FVM è cambiato: respingi la scelta');
select is_empty($$ select * from public.movimenti where operazione like 'Dichiarazione %' $$, 'una clausola non muove crediti');

select * from finish();
rollback;
