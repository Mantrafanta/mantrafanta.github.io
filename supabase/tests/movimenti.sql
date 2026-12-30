begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- Squadre e persone inventate
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 3) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Triumviro', pg_temp.sq('Uno'), true, false, false),
  ('00000000-0000-0000-0000-000000000002', 'Admin', pg_temp.sq('Due'), false, true, false),
  ('00000000-0000-0000-0000-000000000003', 'Sospeso', null, true, true, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
grant execute on function pg_temp.entra(int) to authenticated;
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione)
select 2026, pg_temp.sq(s), '2026-08-28', c, d, i, o from (values
  ('Uno', 'gol', 'Gol', 20, null), ('Due', 'gol', 'Gol', 30, null),
  ('Uno', 'trattativa', 'Rossi', -12, 'X-1'), ('Due', 'trattativa', 'Rossi', 12, 'X-1')) v (s, c, d, i, o);
create temp table m as select id, causale || ' ' || (select nome from sq where sq.id = squadra) as chi
  from public.movimenti where squadra in (select id from sq);
grant select on m, sq to authenticated;

select throws_ok('update public.movimenti set importo = 1',
  'Un movimento non si modifica e non si cancella: si corregge con un movimento contrario', 'un movimento non si modifica');
select throws_ok('delete from public.movimenti',
  'Un movimento non si modifica e non si cancella: si corregge con un movimento contrario', 'non si cancella');
select throws_ok('truncate public.movimenti cascade',
  'Un movimento non si modifica e non si cancella: si corregge con un movimento contrario', 'e non si svuota la tabella');
select throws_ok($$ insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo)
  values (2026, pg_temp.sq('Uno'), '2026-08-28', 'gol', 'Zero', 0) $$, '23514', null, 'un movimento da zero crediti non esiste');

set local role anon;
select throws_ok('select * from public.movimenti', '42501', null, 'senza accesso i movimenti non si leggono');
select throws_ok('select * from public.saldi', '42501', null, 'e i saldi nemmeno');
set local role authenticated;
select pg_temp.entra(3);
select is_empty('select * from public.saldi', 'chi è sospeso non vede i saldi');

select pg_temp.entra(2);
select is((select sum(importo)::int from public.saldi where squadra = (select id from sq where nome = 'Squadra Uno')), 8,
  'il saldo è la somma dei movimenti');
select throws_ok('update public.movimenti set importo = 1', '42501', null, 'dall''app nessuno modifica');
select throws_ok('delete from public.movimenti', '42501', null, 'nessuno cancella');
select throws_ok($$ insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo)
  select 2026, id, '2026-08-28', 'gol', 'Regalo', 99 from sq $$, '42501', null, 'e nessuno aggiunge a mano');
select throws_ok($$ select public.movimento_correggi(id, 'Prova') from m where chi = 'gol Squadra Uno' $$, '42501',
  'Questa operazione spetta al Triumvirato', 'l''admin non corregge');

select pg_temp.entra(1);
select throws_ok($$ select public.movimento_correggi(id, 'Prova') from m where chi = 'gol Squadra Uno' $$,
  'È un movimento della tua squadra: deve correggerlo un altro membro del Triumvirato', 'nessuno corregge da solo la propria squadra');
select throws_ok($$ select public.movimento_correggi(id, 'Prova') from m where chi = 'trattativa Squadra Due' $$,
  'I crediti di una trattativa si correggono dalla trattativa', 'una trattativa non si corregge da un lato solo');
select throws_ok($$ select public.movimento_correggi(id, ' ') from m where chi = 'gol Squadra Due' $$,
  'Scrivi il motivo della correzione', 'serve il motivo');
select lives_ok($$ select public.movimento_correggi(id, 'Contati due volte') from m where chi = 'gol Squadra Due' $$, 'con il motivo si corregge');
select results_eq($$ select importo, descrizione, autore from public.movimenti where squadra = (select id from sq where nome = 'Squadra Due')
  and causale = 'gol' order by id $$, $$ values (30, 'Gol', null::uuid),
  (-30, 'Correzione: Contati due volte', '00000000-0000-0000-0000-000000000001'::uuid) $$, 'restano sia l''errore sia la correzione, con l''autore');
select throws_ok($$ select public.movimento_correggi(id, 'Ancora') from m where chi = 'gol Squadra Due' $$,
  'Questo movimento è già stato corretto', 'una volta sola');
select throws_ok($$ select public.movimento_correggi(id, 'Ancora') from public.movimenti where corregge is not null $$,
  'È già una correzione: non si può correggere', 'e una correzione non si corregge');

select * from finish();
rollback;
