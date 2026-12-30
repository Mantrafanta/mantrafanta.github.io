begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'), ('00000000-0000-0000-0000-000000000002', 'altro@example.com');
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false);
insert into public.giocatori (id, nome, reparto, ruoli) values
  (900001, 'Rossi', 'C', '{C}'), (900002, 'Bianchi', 'D', '{DC}'), (900003, 'Verdi', 'A', '{PC}');
insert into public.tesseramenti (giocatore, squadra, prezzo, dal, al) values
  (900001, pg_temp.sq('Uno'), 10, null, null), (900003, pg_temp.sq('Uno'), 30, null, '2026-10-01');
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.acquisto(p_giocatore int, p_squadra text, p_prezzo int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('giocatore', p_giocatore, 'squadra', pg_temp.sq(p_squadra), 'prezzo', p_prezzo)) $$;
create function pg_temp.prezzo(p_prima int, p_prezzo int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('giocatore', 900001, 'squadra', pg_temp.sq('Uno'), 'prima', p_prima, 'prezzo', p_prezzo)) $$;
create function pg_temp.carica(p_acquisti jsonb, p_prezzi jsonb, p_data date default '2026-12-01') returns int
language sql as $$ select public.rose_importa('rose.xlsx', repeat('b', 64), p_data, p_acquisti, p_prezzi) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok($$ select pg_temp.carica(pg_temp.acquisto(900002, 'Due', 5), '[]') $$, '42501', null, 'senza accesso non si carica');
set local role authenticated;
select pg_temp.entra(2);
select throws_ok($$ select pg_temp.carica(pg_temp.acquisto(900002, 'Due', 5), '[]') $$, '42501', null, 'chi non è admin nemmeno');
select pg_temp.entra(1);
select throws_ok($$ select pg_temp.carica('[]', '[]') $$, 'Non c''è niente da salvare');
select throws_ok($$ select pg_temp.carica(pg_temp.acquisto(900002, 'Due', 5), '[]', null) $$, 'Manca la data degli acquisti');
select throws_ok($$ select pg_temp.carica(pg_temp.acquisto(900002, 'Due', 5), '[]', current_date + 2) $$,
  'La data degli acquisti non può essere nel futuro');
select throws_ok($$ select pg_temp.carica(pg_temp.acquisto(900001, 'Due', 5), '[]') $$,
  'Rossi in quella data è già di una squadra', 'chi è di una squadra non si compra');
select throws_ok($$ select pg_temp.carica(pg_temp.acquisto(900003, 'Due', 5), '[]', '2026-09-01') $$,
  'Verdi in quella data è già di una squadra', 'nemmeno con una data in cui lo era ancora');
select throws_ok($$ select pg_temp.carica(pg_temp.acquisto(900099, 'Due', 5), '[]') $$,
  'Il giocatore con id 900099 non è nell''app: carica prima la lista calciatori');
select throws_ok($$ select pg_temp.carica(pg_temp.acquisto(900002, 'Due', 5), pg_temp.prezzo(11, 12)) $$,
  'Il prezzo di Rossi è cambiato nel frattempo: carica di nuovo il file', 'se il prezzo non è più quello visto si ferma');
reset role;
select is_empty('select * from public.tesseramenti where giocatore = 900002', 'e l''acquisto dello stesso file non resta');
select is_empty($$ select * from public.caricamenti where file = 'rose.xlsx' $$, 'nemmeno nell''elenco dei caricamenti');

set local role authenticated;
select lives_ok($$ select pg_temp.carica(pg_temp.acquisto(900002, 'Due', 5) || pg_temp.acquisto(900003, 'Due', 0), pg_temp.prezzo(10, 12)) $$,
  'acquisti e prezzi si salvano insieme');
reset role;
select results_eq('select giocatore, squadra, prezzo, dal from public.tesseramenti where giocatore between 900001 and 900003 and al is null order by 1',
  $$ values (900001, pg_temp.sq('Uno'), 12, null::date), (900002, pg_temp.sq('Due'), 5, '2026-12-01'::date),
     (900003, pg_temp.sq('Due'), 0, '2026-12-01'::date) $$, 'con squadra, prezzo e data giusti');
select is((select prezzo from public.tesseramenti where giocatore = 900003 and al is not null), 30, 'il passaggio precedente resta com''era');
select is((select count(*)::int from interno.registro where tabella = 'tesseramenti' and motivo like 'Caricamento %'), 3,
  'il registro collega le modifiche al caricamento');
select is_empty('select * from public.movimenti where squadra in (select id from sq)', 'i crediti non cambiano');

select * from finish();
rollback;
