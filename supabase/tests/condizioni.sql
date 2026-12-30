begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 3) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', pg_temp.sq('Uno'), false, true),
  ('00000000-0000-0000-0000-000000000002', 'Dario', pg_temp.sq('Due'), false, false),
  ('00000000-0000-0000-0000-000000000003', 'Elio', pg_temp.sq('Tre'), true, false);
insert into public.giocatori (id, nome, reparto, ruoli)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}' from generate_series(1, 2) n;
insert into public.tesseramenti (giocatore, squadra, prezzo) values (900001, pg_temp.sq('Uno'), 10), (900002, pg_temp.sq('Uno'), 10);
insert into public.sessioni (nome, dal) values ('Prova', current_date - 1);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.t() returns int language sql security definer as $$ select max(id) from public.trattative $$;
create function pg_temp.giugno() returns date language sql security definer as $$
  select make_date(anno + 1, 6, 30) from public.stagioni where stato = 'in_corso' $$;
create function pg_temp.salva(p_condizioni jsonb, p_giocatore int default 900001) returns void language sql as $$
  select public.trattativa_salva(pg_temp.t(), 0, 20, (now() at time zone 'Europe/Rome')::date,
    jsonb_build_array(jsonb_build_object('giocatore', p_giocatore, 'da', pg_temp.sq('Uno'))), p_condizioni) $$;
create function pg_temp.c(p_tipo text, p_paga text, p_importo int, p_scadenza date, p_testo text, p_altro jsonb default '{}') returns jsonb
language sql as $$ select jsonb_build_array(jsonb_build_object('tipo', p_tipo, 'paga', pg_temp.sq(p_paga), 'importo', p_importo,
  'scadenza', p_scadenza, 'testo', p_testo) || p_altro) $$;
-- I cinque esempi delle specifiche.
create function pg_temp.cinque() returns jsonb language sql as $$
  select pg_temp.c('certa', 'Due', 6, pg_temp.giugno(), null, '{"giocatore": 900001}')
    || pg_temp.c('evento', 'Due', 1, pg_temp.giugno(), 'presenza', '{"massimo": 11}')
    || pg_temp.c('soglia', 'Due', 3, pg_temp.giugno(), 'fa 30 presenze')
    || pg_temp.c('soglia', 'Uno', 4, pg_temp.giugno(), 'non raggiunge 9 gol')
    || '[{"tipo": "libera", "testo": "Accordo particolare"}]' $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok('select * from public.condizioni', '42501', null, 'senza accesso le condizioni non si leggono');
set local role authenticated;
select pg_temp.entra(1);
select public.trattativa_crea(pg_temp.sq('Due'));
select lives_ok($$ select pg_temp.salva(pg_temp.cinque()) $$, 'i cinque esempi delle specifiche si registrano');
select results_eq('select tipo, paga, importo, massimo, testo from public.condizioni order by id', $$ values
  ('certa', pg_temp.sq('Due'), 6, null::int, null::text), ('evento', pg_temp.sq('Due'), 1, 11, 'presenza'),
  ('soglia', pg_temp.sq('Due'), 3, null, 'fa 30 presenze'), ('soglia', pg_temp.sq('Uno'), 4, null, 'non raggiunge 9 gol'),
  ('libera', null, null, null, 'Accordo particolare') $$, 'nell''ordine in cui sono scritti');
create temp table prima as select id from public.condizioni;
select pg_temp.salva(pg_temp.cinque());
select pg_temp.salva(null);
select results_eq('select id from public.condizioni order by id', 'select id from prima order by id', 'salvando senza cambiarle restano le stesse');

select throws_ok($$ select pg_temp.salva(pg_temp.c('soglia', 'Tre', 3, pg_temp.giugno(), 'fa 30 presenze')) $$,
  'Una condizione la paga una delle due squadre');
select throws_ok($$ select pg_temp.salva(pg_temp.c('certa', 'Due', null, pg_temp.giugno(), null)) $$, 'Una condizione è incompleta: controllala e riprova', 'serve l''importo');
select throws_ok($$ select pg_temp.salva(pg_temp.c('certa', 'Due', -6, pg_temp.giugno(), null)) $$, 'Una condizione è incompleta: controllala e riprova', 'positivo');
select throws_ok($$ select pg_temp.salva(pg_temp.c('soglia', 'Due', 3, null, 'fa 30 presenze')) $$, 'Una condizione è incompleta: controllala e riprova', 'serve la scadenza');
select throws_ok($$ select pg_temp.salva(pg_temp.c('soglia', 'Due', 3, pg_temp.giugno(), null)) $$, 'Una condizione è incompleta: controllala e riprova', 'serve la condizione');
select throws_ok($$ select pg_temp.salva(pg_temp.c('evento', 'Due', 3, pg_temp.giugno(), 'gol', '{"massimo": 2}')) $$, 'Una condizione è incompleta: controllala e riprova', 'il massimo non è meno di un evento');
select throws_ok($$ select pg_temp.salva(pg_temp.c('certa', 'Due', 3, pg_temp.giugno(), null, '{"giocatore": 900002}')) $$, 'Una condizione è incompleta: controllala e riprova', 'il giocatore è uno di quelli scambiati');

select pg_temp.salva(pg_temp.c('soglia', 'Due', 3, current_date - 10, 'fa 30 presenze'));
select throws_ok('select public.trattativa_proponi(pg_temp.t())', 'Una condizione scade prima della data di effetto');
select pg_temp.salva(pg_temp.cinque());
select pg_temp.entra(2);
select is_empty('select * from public.condizioni', 'le condizioni di una bozza non le vede nessun altro');
select pg_temp.entra(1);
select public.trattativa_proponi(pg_temp.t());
select public.trattativa_ritira(pg_temp.t(), true);
select is((select count(*)::int from public.condizioni where trattativa = pg_temp.t()), 5, 'modificando una proposta si ricopiano');
select pg_temp.salva(null, 900002);
select is((select giocatore from public.condizioni where trattativa = pg_temp.t() and tipo = 'certa'), null, 'tolto il giocatore, la condizione resta senza');
select pg_temp.salva(pg_temp.cinque() || pg_temp.c('certa', 'Due', 9, pg_temp.giugno() + 1, null));
select public.trattativa_proponi(pg_temp.t());

select pg_temp.entra(3);
select lives_ok('select public.trattativa_approva(pg_temp.t(), true)', 'si approva');
select results_eq('select squadra, importo from public.movimenti where data = pg_temp.giugno() order by importo',
  $$ values (pg_temp.sq('Due'), -6), (pg_temp.sq('Uno'), 6) $$, 'l''importo a data certa è già registrato, con la sua data');
select results_eq($$ select attuale, previsto from public.budget where squadra = pg_temp.sq('Uno') and voce = 'trattativa' $$,
  $$ values (20, 26) $$, 'e il budget previsto lo conta');
select results_eq('select importo, maturato from public.condizioni where trattativa = pg_temp.t() and importo is not null order by id',
  $$ values (6, 6), (1, null::int), (3, null), (4, null), (9, null) $$, 'le altre, e quelle di un''altra stagione, restano aperte');
select throws_ok($$ insert into public.condizioni (trattativa, tipo, testo) values (pg_temp.t(), 'libera', 'x') $$, '42501', null, 'si scrive solo con le funzioni');
select throws_ok($$ select pg_temp.salva('[]') $$, 'Questa bozza non esiste più', 'dopo la proposta non si cambiano');

select * from finish();
rollback;
