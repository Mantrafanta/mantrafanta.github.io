begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- Persone e squadre inventate
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create function pg_temp.sq(p text) returns int language sql security definer as $$ select id from public.squadre where nome = 'Squadra ' || p $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'uno@example.com'), ('00000000-0000-0000-0000-000000000002', 'due@example.com');
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Triumviro', true, false), ('00000000-0000-0000-0000-000000000002', 'Admin', false, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
-- Una stagione lontana, così l'asta è sempre nel futuro.
insert into public.stagioni (anno) values (2090);
insert into public.parametri (stagione, chiave, valore) select 2090, chiave, valore from public.parametri where stagione = 2027;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ---------------------------------------------------------------- Slot
create function pg_temp.slot(t int, b int, c int, e int, u int, s text default 'Uno') returns text language sql as $$
  select interno.problema_slot(2090, pg_temp.sq(s), t, b, c, e, u) $$;
select is(pg_temp.slot(2, 3, 2, 4, 0), null, '5 contratti e 2 conferme lasciano 4 posti');
select is(pg_temp.slot(2, 3, 2, 5, 0), '12 giocatori, il massimo è 11', 'ma non 5');
select is(pg_temp.slot(3, 5, 3, 0, 0), null, '8 contratti e 3 conferme sono il massimo');
select is(pg_temp.slot(4, 0, 0, 0, 0), '4 contratti da 3 ANNI, il massimo è 3');
select is(pg_temp.slot(0, 6, 0, 0, 0), '6 contratti da 2 ANNI, il massimo è 5');
select is(pg_temp.slot(0, 0, 4, 0, 0), '4 conferme, il massimo è 3', 'le conferme non usano gli slot ordinari');
select is(pg_temp.slot(0, 0, 0, 5, 6), null, 'acquisti estivi e U21 stanno ovunque');
update public.parametri set valore = 7 where stagione = 2090 and chiave = 'slot_ordinari';
select is(pg_temp.slot(3, 5, 0, 0, 0), '8 contratti, il massimo è 7', 'i limiti sono i parametri della stagione');
update public.parametri set valore = 8 where stagione = 2090 and chiave = 'slot_ordinari';
update public.stagioni set coppa = pg_temp.sq('Uno') where anno = 2090;
select is(pg_temp.slot(3, 5, 3, 0, 1), null, 'chi ha vinto la Coppa ha un posto in più per un U21');
select is(pg_temp.slot(3, 5, 3, 0, 2), '13 giocatori, il massimo è 12', 'uno solo');
select is(pg_temp.slot(3, 5, 3, 1, 0), '12 giocatori, il massimo è 11', 'e non per gli altri');
select is(pg_temp.slot(3, 5, 3, 0, 1, 'Due'), '12 giocatori, il massimo è 11', 'le altre squadre no');

-- ---------------------------------------------------------- Calendario
set local role anon;
select throws_ok($$ select public.stagione_calendario(2090, '2090-08-28', null, null, null) $$, '42501', null, 'senza accesso no');
set local role authenticated;
select pg_temp.entra(2);
select throws_ok($$ select public.stagione_calendario(2090, '2090-08-28', null, null, null) $$, '42501',
  'Questa operazione spetta al Triumvirato', 'nemmeno l''admin');
select pg_temp.entra(1);
select throws_ok($$ select public.stagione_calendario(2090, '2091-08-28', null, null, null) $$, 'L''asta della stagione 2090/91 è nel 2090');
select throws_ok($$ select public.stagione_calendario(2090, null, null, '2090-09-01', null) $$, 'Manca la data dell''asta');
select throws_ok($$ select public.stagione_calendario(2090, '2090-08-28', '2090-08-29 12:00', null, null) $$,
  'Le dichiarazioni si chiudono entro il giorno dell''asta');
select throws_ok($$ select public.stagione_calendario(2090, '2090-08-28', null, '2090-08-27', null) $$, 'I contratti nuovi si dichiarano dopo l''asta');
select lives_ok($$ select public.stagione_calendario(2090, '2090-08-28', '2090-08-28 12:00', '2090-09-15', pg_temp.sq('Due')) $$, 'le date giuste sì');
select results_eq('select asta_il, dichiarazioni_al, contratti_al, coppa from public.stagioni where anno = 2090',
  $$ values ('2090-08-28'::date, '2090-08-28 10:00+00'::timestamptz, '2090-09-15'::date, pg_temp.sq('Due')) $$, 'l''ora è quella italiana');
reset role;
update public.stagioni set asta_il = '2026-08-28' where anno = 2026;
set local role authenticated;
select throws_ok($$ select public.stagione_calendario(2026, '2026-08-29', null, null, null) $$,
  'L''asta è già passata: si cambiano solo le date di contratti e clausole');
select lives_ok($$ select public.stagione_calendario(2026, '2026-08-28', null, '2090-01-31', null) $$, 'quello sì');

select * from finish();
rollback;
