begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

-- Squadre e persone inventate: 1 e 2 fanno la trattativa, 3 è di un'altra squadra, 4 del Triumvirato, 5 sospeso.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 5) n;
insert into public.utenti (id, nome, squadra, triumvirato, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Uno', pg_temp.sq('Uno'), false, false),
  ('00000000-0000-0000-0000-000000000002', 'Due', pg_temp.sq('Due'), false, false),
  ('00000000-0000-0000-0000-000000000003', 'Tre', pg_temp.sq('Tre'), false, false),
  ('00000000-0000-0000-0000-000000000004', 'Quattro', null, true, false),
  ('00000000-0000-0000-0000-000000000005', 'Cinque', null, true, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
insert into public.sessioni (nome, dal, al) values ('Prova', '2090-01-01', '2090-02-01');
create temp table tr (nome text, id int);
with t as (insert into public.trattative (proponente, altra, autore, stato, sessione, effetto_il, proposta_il)
  select pg_temp.sq('Uno'), pg_temp.sq('Due'), '00000000-0000-0000-0000-000000000001', 'proposta', id, '2090-01-02', now()
  from public.sessioni where nome = 'Prova' returning id)
insert into tr select 'proposta', id from t;
with t as (insert into public.trattative (proponente, altra, autore)
  values (pg_temp.sq('Uno'), pg_temp.sq('Due'), '00000000-0000-0000-0000-000000000001') returning id)
insert into tr select 'bozza', id from t;
create function pg_temp.tr(p text) returns int language sql as $$ select id from tr where nome = p $$;
create function pg_temp.ultimo() returns int language sql as $$ select max(id) from public.allegati $$;

grant select on sq, tr to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;
set local role authenticated;
select pg_temp.entra(3);
select throws_ok($$ select public.allegato_aggiungi(pg_temp.tr('proposta'), '/9j/AAAA') $$, '42501', null, 'un''altra squadra non allega');
select pg_temp.entra(5);
select throws_ok($$ select public.allegato_aggiungi(pg_temp.tr('proposta'), '/9j/AAAA') $$, '42501', null, 'chi è sospeso non allega');
select pg_temp.entra(2);
select throws_ok($$ select public.allegato_aggiungi(pg_temp.tr('bozza'), '/9j/AAAA') $$, 'Questa trattativa non esiste o è ancora una bozza');
select throws_ok($$ select public.allegato_aggiungi(pg_temp.tr('proposta'), 'PHN2Zz4=') $$, 'L''immagine non è valida o è troppo grande', 'solo JPEG');
select throws_ok($$ select public.allegato_aggiungi(pg_temp.tr('proposta'), '/9j/' || repeat('A', 409600)) $$, 'L''immagine non è valida o è troppo grande', 'non troppo grandi');
select lives_ok($$ select public.allegato_aggiungi(pg_temp.tr('proposta'), '/9j/AAAA') $$, 'l''altra squadra allega');
select pg_temp.entra(3);
select is(public.allegato_leggi(pg_temp.ultimo()), '/9j/AAAA', 'chi ha l''accesso lo apre');
select throws_ok($$ select public.allegato_elimina(pg_temp.ultimo()) $$, '42501', null, 'ma non lo elimina');
select throws_ok($$ select * from interno.allegati_immagini $$, '42501', null, 'le immagini non si leggono direttamente');
select set_config('prova.allegato', pg_temp.ultimo()::text, true);
select pg_temp.entra(5);
select throws_ok($$ select public.allegato_leggi(current_setting('prova.allegato')::int) $$, '42501', null, 'chi è sospeso non lo apre');
select is((select count(*) from public.allegati), 0::bigint, 'e non lo vede nell''elenco');
set local role anon;
select throws_ok($$ select public.allegato_leggi(current_setting('prova.allegato')::int) $$, '42501', null, 'senza accesso non si apre');
set local role authenticated;
select pg_temp.entra(4);
select public.allegato_aggiungi(pg_temp.tr('proposta'), '/9j/BBBB'), public.allegato_aggiungi(pg_temp.tr('proposta'), '/9j/CCCC');
select throws_ok($$ select public.allegato_aggiungi(pg_temp.tr('proposta'), '/9j/DDDD') $$, 'Una trattativa può avere al massimo 3 allegati');
select public.allegato_elimina(current_setting('prova.allegato')::int);
select is(public.allegato_leggi(current_setting('prova.allegato')::int), null, 'eliminato, l''immagine non c''è più');
reset role;
select is((select count(*) from interno.registro where tabella = 'allegati' and (coalesce(dopo, prima)::text like '%9j%')), 0::bigint,
  'nel registro non finiscono le immagini');

select * from finish();
rollback;
