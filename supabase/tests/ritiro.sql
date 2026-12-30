begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 2) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', pg_temp.sq('Uno'), false, false),
  ('00000000-0000-0000-0000-000000000002', 'Dario', pg_temp.sq('Due'), true, true);
insert into public.giocatori (id, nome, reparto, ruoli) values (900001, 'Giocatore 1', 'D', '{DC}');
insert into public.tesseramenti (giocatore, squadra, prezzo) values (900001, pg_temp.sq('Uno'), 10);
insert into public.sessioni (nome, dal) values ('Prova', current_date - 1);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.t() returns int language sql security definer as $$ select max(id) from public.trattative $$;
create temp table prima (id int);
grant select, insert on prima to authenticated;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok('select * from public.trattative_passaggi', '42501', null, 'senza accesso il percorso non si legge');
select throws_ok($$ select public.trattativa_ritira(1) $$, '42501', null, 'e non si ritira nulla');

set local role authenticated;
select pg_temp.entra(1);
select public.trattativa_crea(pg_temp.sq('Due'));
insert into prima select pg_temp.t();
select public.trattativa_salva(pg_temp.t(), 0, 12, (now() at time zone 'Europe/Rome')::date,
  jsonb_build_array(jsonb_build_object('giocatore', 900001, 'da', pg_temp.sq('Uno'))));
select throws_ok($$ select public.trattativa_ritira(pg_temp.t()) $$, 'Questa trattativa non esiste', 'una bozza si elimina, non si ritira');
select is_empty('select * from public.trattative_passaggi', 'una bozza non ha un percorso');
select public.trattativa_proponi(pg_temp.t());

select pg_temp.entra(2);
select results_eq($$ select p.stato, u.nome from public.trattative_passaggi p join public.utenti u on u.id = p.autore $$,
  $$ values ('proposta', 'Marta') $$, 'tutti vedono chi ha proposto');
select throws_ok($$ select public.trattativa_ritira(pg_temp.t()) $$, '42501', null, 'l''altra squadra non ritira');
select throws_ok($$ insert into public.trattative_passaggi (trattativa, stato) values (pg_temp.t(), 'approvata') $$,
  '42501', null, 'il percorso non si scrive a mano');

select pg_temp.entra(1);
select lives_ok($$ select public.trattativa_ritira(pg_temp.t(), true) $$, 'chi ha proposto ritira per correggere');
select results_eq('select stato from public.trattative order by id', $$ values ('annullata'), ('bozza') $$,
  'la proposta resta annullata e nasce una bozza');
select results_eq($$ select crediti_altra, g.giocatore from public.trattative t join public.trattative_giocatori g on g.trattativa = t.id where stato = 'bozza' $$,
  $$ values (12, 900001) $$, 'con lo stesso accordo');
select results_eq('select stato from public.trattative_passaggi order by id', $$ values ('proposta'), ('annullata') $$,
  'il ritiro entra nel percorso');
select throws_ok($$ select public.trattativa_ritira((select id from prima)) $$,
  'Questa trattativa è già stata annullata: non si può più ritirare');
select pg_temp.entra(2);
select is((select count(*)::int from public.trattative), 1, 'gli altri non vedono la bozza nuova');

select pg_temp.entra(1);
select public.trattativa_proponi(pg_temp.t());
reset role;
update public.sessioni set al = current_date - 1;
set local role authenticated;
select is(public.trattativa_ritira(pg_temp.t()), null, 'si ritira anche a mercato chiuso, senza creare bozze');
select is((select count(*)::int from public.trattative where stato = 'annullata'), 2, 'e la trattativa è annullata');
reset role;
select is((select count(*)::int from interno.registro where tabella = 'trattative_passaggi'), 4, 'ogni passaggio è nel registro');

select * from finish();
rollback;
