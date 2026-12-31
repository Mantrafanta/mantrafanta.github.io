begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 3) n;
insert into public.utenti (id, nome, squadra, triumvirato, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', pg_temp.sq('Uno'), false, false),
  ('00000000-0000-0000-0000-000000000002', 'Sospeso', null, false, true),
  ('00000000-0000-0000-0000-000000000003', 'Elio', pg_temp.sq('Tre'), true, false);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.oggi() returns date language sql as $$ select (now() at time zone 'Europe/Rome')::date $$;
-- L'anno della stagione in corso oggi, che comincia il 1° luglio.
create function pg_temp.anno() returns int language sql as $$ select extract(year from pg_temp.oggi() - interval '6 months')::int $$;
create function pg_temp.giugno(n int) returns date language sql as $$ select make_date(pg_temp.anno() + n, 6, 30) $$;

-- Di Uno: 1-2 "3 ANNI", 3 con il contratto scaduto, 4-10 senza contratto, 11 in partenza. 12 è di Due.
insert into public.giocatori (id, nome, reparto, ruoli) select 900000 + n, 'Giocatore ' || n, 'D', '{DC}' from generate_series(1, 12) n;
insert into public.tesseramenti (giocatore, squadra, prezzo, al)
  select 900000 + n, pg_temp.sq(case n when 12 then 'Due' else 'Uno' end), 5, case n when 11 then pg_temp.oggi() + 5 end from generate_series(1, 12) n;
create function pg_temp.t(n int) returns int language sql security definer as $$ select id from public.tesseramenti where giocatore = 900000 + n $$;
insert into public.contratti (tesseramento, al) values
  (pg_temp.t(1), pg_temp.giugno(3)), (pg_temp.t(2), pg_temp.giugno(3)), (pg_temp.t(3), pg_temp.giugno(0));
create function pg_temp.d() returns int language sql security definer as $$ select max(id) from public.dichiarazioni $$;
create function pg_temp.di(n int) returns int language sql security definer as $$
  select dichiarazione from public.dichiarazioni_giocatori where giocatore = 900000 + n $$;
create function pg_temp.chiedi(n int, p_anni int) returns int language sql as $$ select public.contratto_richiedi(900000 + n, p_anni) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;
update public.stagioni set asta_il = null, dichiarazioni_al = null, contratti_al = null;
insert into public.stagioni (anno) values (pg_temp.anno()) on conflict do nothing;
insert into public.parametri (stagione, chiave, valore)
  select pg_temp.anno(), chiave, valore from public.parametri where stagione = 2027 on conflict do nothing;

set local role anon;
select throws_ok('select public.contratto_richiedi(900004, 2)', '42501', null, 'senza accesso no');
set local role authenticated;
select pg_temp.entra(2);
select throws_ok('select pg_temp.chiedi(4, 2)', '42501', null, 'chi è sospeso nemmeno');
select pg_temp.entra(1);
select throws_ok('select pg_temp.chiedi(4, 2)', 'I contratti nuovi si dichiarano dopo l''asta, fino al giorno deciso dal Triumvirato');
reset role;
alter table public.stagioni drop constraint stagioni_check; -- Le date dell'asta di prova possono cadere in un altro anno.
update public.stagioni set asta_il = pg_temp.oggi() - 1, contratti_al = pg_temp.oggi() where anno = pg_temp.anno();
set local role authenticated;

-- --------------------------------------------------------------- Richieste
select throws_ok('select pg_temp.chiedi(4, 4)', 'Un contratto dura 2 o 3 anni');
select throws_ok('select pg_temp.chiedi(12, 2)', 'Questo giocatore non è della tua squadra');
select throws_ok('select pg_temp.chiedi(11, 2)', 'Questo giocatore non è della tua squadra', 'nemmeno chi sta per partire');
select throws_ok('select pg_temp.chiedi(1, 2)', 'Giocatore 1 è già sotto contratto');
select throws_ok('select pg_temp.chiedi(3, 2)', 'Il contratto di Giocatore 3 è scaduto: può averne un altro solo dopo un nuovo acquisto');
select lives_ok('select pg_temp.chiedi(4, 3)', 'un terzo "3 ANNI" si può');
select throws_ok('select pg_temp.chiedi(4, 2)', 'C''è già una richiesta di contratto per questo giocatore');
select throws_ok('select pg_temp.chiedi(5, 3)', 'Fuori limite: 4 contratti da 3 ANNI, il massimo è 3', 'contano anche le richieste in attesa');
select lives_ok('select pg_temp.chiedi(5, 2)', 'un "2 ANNI" sì');
select is_empty('select * from public.rose where giocatore in (900004, 900005) and contratto_al is not null', 'ma nessuno vale prima dell''approvazione');

-- ------------------------------------------------------------ Approvazione
select pg_temp.entra(3);
select lives_ok('select public.dichiarazione_approva(pg_temp.d())', 'il Triumvirato approva il "2 ANNI"');
select lives_ok('select public.dichiarazione_approva(pg_temp.di(4))', 'e il "3 ANNI"');
select results_eq('select giocatore, contratto_anni, contratto_al from public.rose where giocatore in (900004, 900005) order by 1',
  'values (900004, 3, pg_temp.giugno(3)), (900005, 2, pg_temp.giugno(2))', 'con la durata chiesta');
select is_empty($$ select * from public.movimenti where squadra = pg_temp.sq('Uno') $$, 'un contratto non costa crediti');
-- Se nel frattempo i posti sono finiti, non si approva più.
select pg_temp.entra(1);
select pg_temp.chiedi(6, 2);
reset role;
insert into public.contratti (tesseramento, al) select pg_temp.t(n), pg_temp.giugno(1) from generate_series(7, 10) n;
set local role authenticated;
select pg_temp.entra(3);
select throws_ok('select public.dichiarazione_approva(pg_temp.d())', 'Fuori limite: 6 contratti da 2 ANNI, il massimo è 5');
select lives_ok($$ select public.dichiarazione_respingi(pg_temp.d(), 'Posti finiti') $$, 'si respinge');

-- ------------------------------------------------------------- Avanzamento
reset role;
create function pg_temp.anni(n int, p_dopo int) returns text language sql as $$
  select concat_ws(' ', contratto_anni, conferma_no) from interno.candidati(pg_temp.sq('Uno'), pg_temp.anno() + p_dopo) where giocatore = 900000 + n $$;
insert into public.stagioni (anno) select pg_temp.anno() + n from generate_series(1, 3) n on conflict do nothing;
update public.stagioni set asta_il = make_date(anno, 8, 28) where anno > pg_temp.anno();
insert into public.parametri (stagione, chiave, valore)
  select pg_temp.anno() + n, chiave, valore from public.parametri, generate_series(1, 3) n where stagione = pg_temp.anno() on conflict do nothing;
select is(pg_temp.anni(4, 1), '2 È sotto contratto', 'dopo un anno un "3 ANNI" è un "2 ANNI"');
select is(pg_temp.anni(4, 2), '2 È sotto contratto', 'e lo resta nell''ultima stagione');
select is(pg_temp.anni(4, 3), 'Il suo contratto è scaduto', 'dopo tre è scaduto');
select is(pg_temp.anni(5, 1), '2 È sotto contratto', 'un "2 ANNI" vale anche la stagione dopo');
select is(pg_temp.anni(5, 2), 'Il suo contratto è scaduto', 'dopo due è scaduto');

-- ---------------------------------------------------------------- Decadenza
update public.tesseramenti set al = pg_temp.oggi() where id = pg_temp.t(4);
insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (900004, pg_temp.sq('Due'), 5, pg_temp.oggi());
select results_eq('select squadra, contratto_al from public.rose where giocatore = 900004', $$ select pg_temp.sq('Due'), null::date $$,
  'chi cambia squadra perde il contratto');
-- Un nuovo acquisto riparte da capo.
update public.tesseramenti set al = pg_temp.oggi() where id = pg_temp.t(3);
insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (900003, pg_temp.sq('Uno'), 9, pg_temp.oggi());
delete from public.contratti where tesseramento in (pg_temp.t(9), pg_temp.t(10));
set local role authenticated;
select pg_temp.entra(1);
select lives_ok('select pg_temp.chiedi(3, 2)', 'chi viene ricomprato può avere un contratto nuovo');
select is((select anni from public.dichiarazioni where id = pg_temp.d()), 2, 'con la durata scelta');

select * from finish();
rollback;
