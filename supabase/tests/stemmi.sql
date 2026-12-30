begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- Squadre e persone inventate: 1 e 2 sono presidenti, 3 è admin senza squadra, 4 è sospeso.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 4) n;
insert into public.utenti (id, nome, squadra, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Uno', pg_temp.sq('Uno'), false, false),
  ('00000000-0000-0000-0000-000000000002', 'Due', pg_temp.sq('Due'), false, false),
  ('00000000-0000-0000-0000-000000000003', 'Tre', null, true, false),
  ('00000000-0000-0000-0000-000000000004', 'Quattro', null, true, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.salva(p text, p_fine text) returns void language sql as $$
  select public.stemma_salva(pg_temp.sq(p), 'iVBORw0KGgo' || p_fine, '{#aa0000,#ffffff,#440000}') $$;

grant select on sq to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;
set local role authenticated;
select pg_temp.entra(1);
select throws_ok($$ select pg_temp.salva('Due', 'AAAA') $$, '42501', null, 'il presidente non cambia lo stemma degli altri');
select throws_ok($$ select public.stemma_salva(null, 'iVBORw0KGgoAAAA', '{#aa0000,#ffffff,#440000}') $$, '42501', null, 'serve una squadra');
select throws_ok($$ select public.stemma_salva(pg_temp.sq('Uno'), '/9j/AAAA', '{#aa0000,#ffffff,#440000}') $$, 'L''immagine non è valida o è troppo grande', 'solo PNG');
select throws_ok($$ select pg_temp.salva('Uno', repeat('A', 122880)) $$, 'L''immagine non è valida o è troppo grande', 'non troppo grandi');
select throws_ok($$ select public.stemma_salva(pg_temp.sq('Uno'), 'iVBORw0KGgoAAAA', '{red,#ffffff,#440000}') $$, '23514', null, 'i colori sono solo colori');
select lives_ok($$ select pg_temp.salva('Uno', 'AAAA') $$, 'il presidente carica il suo');
select pg_temp.entra(2);
select is(public.stemma_leggi(pg_temp.sq('Uno')), 'iVBORw0KGgoAAAA', 'gli altri lo vedono');
select throws_ok($$ select public.stemma_togli(pg_temp.sq('Uno')) $$, '42501', null, 'ma non lo tolgono');
select throws_ok($$ select * from interno.stemmi_immagini $$, '42501', null, 'le immagini non si leggono direttamente');
select pg_temp.entra(4);
select throws_ok($$ select public.stemma_leggi(pg_temp.sq('Uno')) $$, '42501', null, 'chi è sospeso non lo vede');
select throws_ok($$ select pg_temp.salva('Uno', 'AAAA') $$, '42501', null, 'e non lo cambia, nemmeno se era admin');
select pg_temp.entra(3);
select throws_ok($$ select pg_temp.salva('Uno', 'BBBB') $$, '42501', null, 'nemmeno l''admin cambia quello degli altri');
select throws_ok($$ select public.stemma_togli(pg_temp.sq('Uno')) $$, '42501', null, 'né lo toglie');
select pg_temp.entra(1);
select pg_temp.salva('Uno', 'BBBB');
select is(public.stemma_leggi(pg_temp.sq('Uno')), 'iVBORw0KGgoBBBB', 'il presidente lo sostituisce');
select public.stemma_togli(pg_temp.sq('Uno'));
select is(public.stemma_leggi(pg_temp.sq('Uno')), null, 'tolto, l''immagine non c''è più');
set local role anon;
select throws_ok($$ select public.stemma_leggi(pg_temp.sq('Uno')) $$, '42501', null, 'senza accesso non si legge');
reset role;
select is((select count(*) from interno.registro where tabella like 'stemmi%' and coalesce(dopo, prima)::text like '%iVBOR%'), 0::bigint,
  'nel registro non finiscono le immagini');

select * from finish();
rollback;
