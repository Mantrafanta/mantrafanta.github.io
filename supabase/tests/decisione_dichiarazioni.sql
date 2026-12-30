begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 3) n;
insert into public.utenti (id, nome, squadra, triumvirato) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', pg_temp.sq('Uno'), true),
  ('00000000-0000-0000-0000-000000000002', 'Dario', pg_temp.sq('Due'), false),
  ('00000000-0000-0000-0000-000000000003', 'Elio', pg_temp.sq('Tre'), true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
insert into public.stagioni (anno, asta_il, dichiarazioni_al) values (2090, '2090-08-28', '2090-08-28 10:00+00');
insert into public.parametri (stagione, chiave, valore) select 2090, chiave, valore from public.parametri where stagione = 2027;
insert into public.giocatori (id, nome, reparto, ruoli, nato_il)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}', '2060-01-01' from generate_series(1, 4) n;
insert into public.tesseramenti (giocatore, squadra, prezzo)
  select 900000 + n, pg_temp.sq('Uno'), case n when 2 then 55 else 7 end from generate_series(1, 4) n;
insert into public.contratti (tesseramento, al) select id, '2092-06-30' from public.tesseramenti where giocatore = 900001;
create function pg_temp.d() returns int language sql security definer as $$ select max(id) from public.dichiarazioni $$;
create function pg_temp.crediti() returns int language sql security definer as $$
  select sum(importo)::int from public.movimenti where operazione = 'Dichiarazione ' || pg_temp.d() $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role authenticated;
select pg_temp.entra(1);
select public.dichiarazione_crea();
select public.dichiarazione_salva(pg_temp.d(), 2, '[{"giocatore": 900002, "come": "conferma"}, {"giocatore": 900003, "come": "conferma"}]');
select pg_temp.entra(3);
select throws_ok('select public.dichiarazione_approva(pg_temp.d())', 'Questa richiesta non c''è più: chi l''ha inviata l''ha ritirata', 'una bozza non si decide');
select pg_temp.entra(1);
select public.dichiarazione_invia(pg_temp.d());

-- ------------------------------------------------------------- Chi decide
select throws_ok('select public.dichiarazione_approva(pg_temp.d())', 'È una richiesta della tua squadra: serve un altro membro del Triumvirato');
select throws_ok($$ select public.dichiarazione_respingi(pg_temp.d(), 'no') $$, 'È una richiesta della tua squadra: serve un altro membro del Triumvirato');
select pg_temp.entra(2);
select throws_ok('select public.dichiarazione_approva(pg_temp.d())', '42501', 'Questa operazione spetta al Triumvirato');
select throws_ok($$ select public.dichiarazione_respingi(pg_temp.d(), 'no') $$, '42501', null);
select throws_ok($$ select public.dichiarazione_riapri(pg_temp.d(), 'no') $$, '42501', null);

-- ---------------------------------------------------------------- Respinta
select pg_temp.entra(3);
select throws_ok($$ select public.dichiarazione_respingi(pg_temp.d(), ' ') $$, 'Scrivi il motivo');
select lives_ok($$ select public.dichiarazione_respingi(pg_temp.d(), 'Manca un U21') $$, 'si respinge con un motivo');
select throws_ok('select public.dichiarazione_approva(pg_temp.d())', 'Questa richiesta è respinta: ricarica la pagina');
select pg_temp.entra(2);
select is_empty('select * from public.dichiarazioni', 'una respinta gli altri non la vedono');
select pg_temp.entra(1);
select results_eq('select stato, motivo from public.dichiarazioni', $$ values ('respinta', 'Manca un U21') $$, 'chi l''ha inviata legge il motivo');
select public.dichiarazione_ritira(pg_temp.d());
select public.dichiarazione_invia(pg_temp.d());

-- --------------------------------------------------------- Rosa cambiata
reset role;
insert into public.contratti (tesseramento, al) select id, '2091-06-30' from public.tesseramenti where giocatore = 900004;
set local role authenticated;
select pg_temp.entra(3);
select throws_ok('select public.dichiarazione_approva(pg_temp.d())',
  'Contratti o prezzi sono cambiati dopo l''invio: respingila, così la squadra la rimanda aggiornata');
reset role;
delete from public.contratti where al = '2091-06-30' and tesseramento = (select id from public.tesseramenti where giocatore = 900004);
set local role authenticated;

-- --------------------------------------------------------------- Approvata
select lives_ok('select public.dichiarazione_approva(pg_temp.d())', 'si approva');
select results_eq($$ select causale, importo, data, stagione from public.movimenti where operazione = 'Dichiarazione ' || pg_temp.d() order by importo $$,
  $$ values ('conferma', -110, '2090-08-28'::date, 2090), ('conferma', -14, '2090-08-28', 2090), ('dirigenza', 55, '2090-08-28', 2090) $$,
  'conferme pagate e bonus, il giorno dell''asta');
select throws_ok('select public.dichiarazione_approva(pg_temp.d())', 'Questa richiesta è approvata: ricarica la pagina', 'una volta sola');
select pg_temp.entra(2);
select results_eq('select stato, count(*)::int from public.dichiarazioni d join public.dichiarazioni_giocatori g on g.dichiarazione = d.id group by 1',
  $$ values ('approvata', 3) $$, 'ora la vedono tutti');
select pg_temp.entra(1);
select throws_ok('select public.dichiarazione_ritira(pg_temp.d())', 'È già stata approvata: per cambiarla deve riaprirla il Triumvirato');

-- ---------------------------------------------------------------- Riaperta
select pg_temp.entra(3);
select throws_ok($$ select public.dichiarazione_riapri(pg_temp.d(), null) $$, 'Scrivi il motivo');
select lives_ok($$ select public.dichiarazione_riapri(pg_temp.d(), 'Conferma sbagliata') $$, 'il Triumvirato la riapre');
select is(pg_temp.crediti(), 0, 'e i crediti si annullano');
select pg_temp.entra(1);
select results_eq('select stato, motivo from public.dichiarazioni', $$ values ('bozza', 'Conferma sbagliata') $$, 'torna una bozza, con il motivo');
select public.dichiarazione_salva(pg_temp.d(), null, '[{"giocatore": 900003, "come": "conferma"}]');
select public.dichiarazione_invia(pg_temp.d());
select pg_temp.entra(3);
select public.dichiarazione_approva(pg_temp.d());
select is(pg_temp.crediti(), -14, 'riapprovata, conta solo l''ultima versione');
reset role;
update public.stagioni set asta_il = '2026-01-02' where anno = 2026;
update public.dichiarazioni set stagione = 2026;
set local role authenticated;
select throws_ok($$ select public.dichiarazione_riapri(pg_temp.d(), 'tardi') $$, 'L''asta è già passata: non si può più riaprire');
select is((select count(*)::int from public.dichiarazioni), 1, 'resta quella approvata');

select * from finish();
rollback;
