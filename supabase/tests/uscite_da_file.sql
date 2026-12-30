begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'), ('00000000-0000-0000-0000-000000000002', 'altro@example.com');
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.oggi() returns date language sql as $$ select (now() at time zone 'Europe/Rome')::date $$;

-- Tutti di Uno: 1 è sotto contratto e in prestito a Due, 2 no, 3 è già ceduto, 4 è arrivato oggi, 5 andrà in prestito.
insert into public.giocatori (id, nome, reparto, ruoli)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}' from generate_series(1, 5) n;
insert into public.tesseramenti (giocatore, squadra, prezzo, dal, al)
  select 900000 + n, pg_temp.sq('Uno'), 10, case n when 4 then pg_temp.oggi() end, case n when 3 then pg_temp.oggi() + 10 end
  from generate_series(1, 5) n;
create function pg_temp.t(n int) returns int language sql security definer as $$
  select min(id) from public.tesseramenti where giocatore = 900000 + n $$;
insert into public.contratti (tesseramento, al) values (pg_temp.t(1), '2090-06-30');
insert into public.prestiti (tesseramento, squadra, dal, al) values
  (pg_temp.t(1), pg_temp.sq('Due'), null, '2090-06-30'), (pg_temp.t(5), pg_temp.sq('Due'), pg_temp.oggi() + 5, '2090-06-30');
create function pg_temp.esce(n int, p_squadra text default 'Uno', p_ricompra text default null) returns int language sql as $$
  select public.rose_importa('rose.xlsx', repeat('f', 64), pg_temp.oggi() - 3,
    case when p_ricompra is null then '[]' else jsonb_build_array(
      jsonb_build_object('giocatore', 900000 + n, 'squadra', pg_temp.sq(p_ricompra), 'prezzo', 7)) end,
    '[]', '[]', jsonb_build_array(jsonb_build_object('giocatore', 900000 + n, 'squadra', pg_temp.sq(p_squadra)))) $$;
create function pg_temp.annulla() returns void language sql as $$
  select public.caricamento_annulla((select max(id) from public.caricamenti where annullato_il is null)) $$;
create function pg_temp.rosa(n int) returns text language sql as $$
  select concat_ws(' ', p.nome, s.nome, r.prezzo, r.prestito_al, r.contratto_al)
  from public.rose r join sq p on p.id = r.proprietaria join sq s on s.id = r.squadra where giocatore = 900000 + n $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role authenticated;
select pg_temp.entra(2);
select throws_ok('select pg_temp.esce(2)', '42501', null, 'solo l''admin toglie qualcuno dalle rose');
select pg_temp.entra(1);
select throws_ok('select pg_temp.esce(2, ''Due'')', 'Giocatore 2 in quella data non è di questa squadra, o è già ceduto: carica di nuovo il file');
select throws_ok('select pg_temp.esce(3)', 'Giocatore 3 in quella data non è di questa squadra, o è già ceduto: carica di nuovo il file');
select throws_ok('select pg_temp.esce(5)', 'Giocatore 5 ha un prestito che comincia dopo quella data');

-- Chi non è più nel file
select lives_ok('select pg_temp.esce(1)', 'chi manca nel file esce, anche se è in prestito');
select is(pg_temp.rosa(1), null, 'e non è più in nessuna rosa');
select is((select al from public.tesseramenti where id = pg_temp.t(1)), pg_temp.oggi(), 'da oggi');
select is((select al from public.prestiti where tesseramento = pg_temp.t(1)), pg_temp.oggi(), 'il prestito finisce');
select is_empty($$ select * from public.movimenti where squadra = pg_temp.sq('Uno') $$, 'e nessun credito si muove: ci pensa Leghe');
select lives_ok('select pg_temp.annulla()', 'se il file era sbagliato si annulla');
select is(pg_temp.rosa(1), 'Squadra Uno Squadra Due 10 2090-06-30 2090-06-30', 'e tornano rosa, prestito e contratto');
select lives_ok('select pg_temp.esce(4)', 'anche chi è arrivato oggi può uscire');

-- Svincolato e ricomprato da un'altra squadra
select throws_ok('select pg_temp.esce(4, ''Uno'', ''Due'')', null, null, 'non prima di essere arrivato');
select lives_ok('select pg_temp.esce(2, ''Uno'', ''Due'')', 'uscita e acquisto si salvano insieme');
select is(pg_temp.rosa(2), 'Squadra Due Squadra Due 7', 'il giocatore è della squadra nuova');
select results_eq('select al from public.tesseramenti where giocatore = 900002 order by id',
  $$ values (pg_temp.oggi() - 3), (null) $$, 'dal giorno dell''acquisto');
select lives_ok('select pg_temp.annulla()', 'e si annullano insieme');
select is(pg_temp.rosa(2), 'Squadra Uno Squadra Uno 10', 'tornando com''era');

select hasnt_function('public', 'svincolo_richiedi', 'gli svincoli non si chiedono più dall''app');

select * from finish();
rollback;
