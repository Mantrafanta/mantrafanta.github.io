begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 4) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', pg_temp.sq('Uno'), false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'Dario', pg_temp.sq('Due'), true, true, false),
  ('00000000-0000-0000-0000-000000000003', 'Senza squadra', null, true, true, false),
  ('00000000-0000-0000-0000-000000000004', 'Sospeso', pg_temp.sq('Tre'), false, false, true);
insert into public.giocatori (id, nome, reparto, ruoli)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}' from generate_series(1, 4) n;
insert into public.tesseramenti (giocatore, squadra, prezzo) values
  (900001, pg_temp.sq('Uno'), 10), (900002, pg_temp.sq('Due'), 20), (900003, pg_temp.sq('Uno'), 5), (900004, pg_temp.sq('Tre'), 5);
insert into public.prestiti (tesseramento, squadra, al)
  select id, pg_temp.sq('Tre'), current_date + 30 from public.tesseramenti where giocatore = 900003;
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.fra(n int) returns date language sql as $$ select (now() at time zone 'Europe/Rome')::date + n $$;
create function pg_temp.t() returns int language sql security definer as $$ select max(id) from public.trattative $$;
create function pg_temp.g(p_giocatore int, p_da text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('giocatore', p_giocatore, 'da', pg_temp.sq(p_da))) $$;
create function pg_temp.salva(p_giocatori jsonb, p_effetto date default pg_temp.fra(0), p_paga int default 0) returns void
language sql as $$ select public.trattativa_salva(pg_temp.t(), p_paga, 0, p_effetto, p_giocatori) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok('select * from public.trattative', '42501', null, 'senza accesso le trattative non si leggono');
select throws_ok($$ select public.trattativa_crea(pg_temp.sq('Due')) $$, '42501', null, 'e non si creano');
set local role authenticated;
select pg_temp.entra(4);
select throws_ok($$ select public.trattativa_crea(pg_temp.sq('Due')) $$, '42501', null, 'chi è sospeso non tratta');
select pg_temp.entra(3);
select throws_ok($$ select public.trattativa_crea(pg_temp.sq('Due')) $$, '42501', null, 'chi non ha una squadra nemmeno');
select pg_temp.entra(1);
select throws_ok($$ select public.trattativa_crea(pg_temp.sq('Uno')) $$, 'Scegli un''altra squadra');
select lives_ok($$ select public.trattativa_crea(pg_temp.sq('Due')) $$, 'a mercato chiuso si può scrivere una bozza');
select lives_ok($$ select pg_temp.salva(pg_temp.g(900001, 'Uno') || pg_temp.g(900002, 'Due'), null, 7) $$, 'e salvarla, anche incompleta');
select results_eq('select crediti_proponente, stato from public.trattative', $$ values (7, 'bozza') $$, 'chi l''ha scritta la vede');
select is((select count(*)::int from public.trattative_giocatori), 2, 'con i suoi giocatori');
select throws_ok($$ insert into public.trattative (proponente, altra, autore)
  values (pg_temp.sq('Uno'), pg_temp.sq('Due'), '00000000-0000-0000-0000-000000000001') $$, '42501', null, 'si scrive solo con le funzioni');
select throws_ok($$ select pg_temp.salva(pg_temp.g(900004, 'Tre')) $$, 'Un giocatore può cederlo solo una delle due squadre');
select throws_ok($$ select pg_temp.salva('[]', null, -1) $$, 'I crediti sono un numero intero, da zero in su');

select pg_temp.entra(2);
select is_empty('select * from public.trattative', 'l''altra squadra, anche se è admin e Triumvirato, non vede la bozza');
select is_empty('select * from public.trattative_giocatori', 'né i giocatori');
select throws_ok($$ select pg_temp.salva('[]') $$, 'Questa bozza non esiste più', 'e non la modifica');
select throws_ok($$ select public.trattativa_proponi(pg_temp.t()) $$, 'Questa bozza non esiste più', 'e non la propone');

select pg_temp.entra(1);
select throws_ok($$ select public.trattativa_proponi(pg_temp.t()) $$, 'Il mercato è chiuso: puoi solo salvare una bozza');
reset role;
insert into public.sessioni (nome, dal) values ('Prova', pg_temp.fra(-1));
set local role authenticated;
select throws_ok($$ select public.trattativa_proponi(pg_temp.t()) $$, 'Manca la data di effetto');
select pg_temp.salva(pg_temp.g(900001, 'Uno'), pg_temp.fra(-1));
select throws_ok($$ select public.trattativa_proponi(pg_temp.t()) $$, 'La data di effetto è già passata');
select pg_temp.salva('[]');
select throws_ok($$ select public.trattativa_proponi(pg_temp.t()) $$, 'Scegli almeno un giocatore');
select pg_temp.salva(pg_temp.g(900002, 'Uno'));
select throws_ok($$ select public.trattativa_proponi(pg_temp.t()) $$,
  'Giocatore 2 non è più di Squadra Uno: toglilo dalla trattativa', 'si cede solo chi si possiede');
select pg_temp.salva(pg_temp.g(900003, 'Uno'));
select throws_ok($$ select public.trattativa_proponi(pg_temp.t()) $$, 'Giocatore 3 è in prestito: si può scambiare solo quando torna');

select pg_temp.salva(pg_temp.g(900001, 'Uno') || pg_temp.g(900002, 'Due'));
select lives_ok($$ select public.trattativa_proponi(pg_temp.t()) $$, 'una trattativa completa si propone');
select throws_ok($$ select pg_temp.salva('[]') $$, 'Questa trattativa è già stata proposta: non si modifica più');
select pg_temp.entra(2);
select results_eq('select t.stato, count(*)::int from public.trattative t join public.trattative_giocatori g on g.trattativa = t.id group by 1',
  $$ values ('proposta', 2) $$, 'una proposta la vedono tutti');
select public.trattativa_crea(pg_temp.sq('Uno'));
select lives_ok($$ select public.trattativa_elimina_bozza(pg_temp.t()) $$, 'una bozza si elimina');
select throws_ok($$ select public.trattativa_elimina_bozza(pg_temp.t()) $$, 'Questa bozza non esiste più', 'una proposta di altri no');

select * from finish();
rollback;
