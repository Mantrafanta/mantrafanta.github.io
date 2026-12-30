begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Squadre, persone e giocatori inventati.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 3) n;
insert into public.utenti (id, nome, squadra, sospeso) values ('00000000-0000-0000-0000-000000000001', 'Uno', pg_temp.sq('Uno'), false),
  ('00000000-0000-0000-0000-000000000002', 'Senza squadra', null, false), ('00000000-0000-0000-0000-000000000003', 'Sospeso', pg_temp.sq('Due'), true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
-- Conta solo la stagione inventata, ancora senza la data dell'asta.
update public.stagioni set stato = 'chiusa';
insert into public.stagioni (anno) values (2090);
insert into public.parametri (stagione, chiave, valore) select 2090, chiave, valore from public.parametri where stagione = 2027;
-- 1 sotto contratto, 2 con il contratto scaduto, 3 da confermare, 4 dell'altra squadra
insert into public.giocatori (id, nome, reparto, ruoli, nato_il)
  select 900000 + n, 'Giocatore ' || n, 'A', '{PC}', '2060-01-01' from generate_series(1, 4) n;
insert into public.tesseramenti (giocatore, squadra, prezzo) select 900000 + n, pg_temp.sq(case n when 4 then 'Due' else 'Uno' end), 10 - n from generate_series(1, 4) n;
insert into public.contratti (tesseramento, al) select id, case giocatore when 900001 then date '2091-06-30' else '2090-06-30' end
  from public.tesseramenti where giocatore in (900001, 900002);
create temp table prima as select count(*) n from interno.registro;

grant select on sq to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
select pg_temp.entra(2);
select throws_ok('select public.simulatore_leggi()', '42501', null, 'serve una squadra');
select pg_temp.entra(3);
select throws_ok('select public.simulatore_leggi()', '42501', null, 'chi è sospeso no');
select pg_temp.entra(1);
select results_eq($$ select x->>'stagione', x->>'asta', x->>'fissata' from public.simulatore_leggi() x $$, $$ values ('2090', '2090-08-31', 'false') $$,
  'senza una data si conta il 31 agosto');
select results_eq($$ select c->>'nome', c->>'contratto_anni', c->>'conferma', c->>'contratto_no' from public.simulatore_leggi() x, jsonb_array_elements(x->'candidati') c $$,
  $$ values ('Giocatore 1', '2', null, 'false'), ('Giocatore 2', null, null, 'true'), ('Giocatore 3', null, '14', 'false') $$, 'solo la propria rosa, con costi e divieti');
select throws_ok($$ select * from public.dichiarazione_candidati(pg_temp.sq('Uno'), 2090) $$, 'Il Triumvirato non ha ancora fissato la data dell''asta', 'la dichiarazione vera aspetta la data');
reset role;
update public.stagioni set asta_il = '2090-08-20' where anno = 2090;
set local role authenticated;
select results_eq($$ select x->>'asta', x->>'fissata' from public.simulatore_leggi() x $$, $$ values ('2090-08-20', 'true') $$);
select results_eq($$ select giocatore, conferma, conferma_no from public.dichiarazione_candidati(pg_temp.sq('Uno'), 2090) $$,
  $$ select (c->>'giocatore')::int, (c->>'conferma')::int, c->>'conferma_no' from public.simulatore_leggi() x, jsonb_array_elements(x->'candidati') c $$,
  'le regole sono le stesse della dichiarazione');
reset role;
select is((select count(*) from interno.registro), (select n + 1 from prima), 'non scrive niente: nel registro c''è solo la data cambiata qui');
update public.stagioni set stato = 'chiusa' where anno = 2090;
set local role authenticated;
select throws_ok('select public.simulatore_leggi()', 'La stagione nuova non è ancora preparata: ci pensa l''admin, in Parametri');

select * from finish();
rollback;
